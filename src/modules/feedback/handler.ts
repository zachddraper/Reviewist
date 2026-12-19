/**
 * The feedback route on the developer's server: one standard `Request` in, `Response` out, so
 * it fits any framework. It checks every input where it enters and enforces who sees what:
 * a user gets only their own reports and only public replies; reviewers get everything.
 * Uses only web standards (no Node), so it also runs on edge runtimes.
 *
 * GET              the user's own reports
 * GET ?view=all    every report (reviewers only)
 * GET ?id=…        one report
 * POST {action: "send", kind, text, capture}
 *      (with the reviewer key, also `developer`: html, codeLocation, snippet, snippetLanguage;
 *      saved as a Developer note that only reviewers see, decision 0036)
 * POST {action: "reply", id, text, visibility?}   users' replies are always public
 *      (with the reviewer key, also `by` and `author`: developer or agent)
 * POST {action: "status", id, status}             reviewers only
 */
import { feedbackLimits, FeedbackInputError, parseId, parseReply, parseSend, parseStatus } from "./checks.ts";
import { forReviewer, forUser, type NewReport, type Report, ReportError, type ReportReply, readReport, reportSchemaVersion } from "./report.ts";
import type { FeedbackStore } from "./store.ts";

/** Who is asking, as the developer's own code knows them. */
export type FeedbackPerson = {
  id: string;
  /** Shown with their reports and replies. */
  name?: string;
  /** Sees and answers every user's reports. */
  reviewer?: boolean;
};

export type FeedbackHandlerOptions = {
  store: FeedbackStore;
  /** The developer's code: who sent this request, or null when no one is signed in. */
  identify: (request: Request) => FeedbackPerson | null | undefined | Promise<FeedbackPerson | null | undefined>;
  /** Called when a store or `identify` fails, with what went wrong. The user is told only that it failed. */
  onError?: (error: unknown) => void;
  /**
   * The key Reviewist's Live window reads and sends with, from the developer's PC (v1.1 step 5): make one with
   * `reviewist live key` and keep it in a server-only environment variable. A request with
   * `Authorization: Bearer <key>` is a reviewer, without `identify`. At least 32 characters;
   * give a list to change keys without a gap.
   */
  reviewerKey?: string | readonly string[];
};

/** The reviewer Reviewist reads and sends as with the reviewer key. */
export const reviewistReviewer: FeedbackPerson = { id: "reviewist", name: "Developer", reviewer: true };

const reviewerKeyMin = 32;

async function digest(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

/** Whether `given` is one of the keys, comparing digests so the time taken says nothing. */
async function keyMatches(given: string, keys: readonly Uint8Array[]): Promise<boolean> {
  const d = await digest(given);
  let found = false;
  for (const k of keys) {
    let diff = 0;
    for (let i = 0; i < k.length; i++) diff |= (k[i] as number) ^ (d[i] as number);
    if (diff === 0) found = true;
  }
  return found;
}

const replyAuthors = ["developer", "agent"] as const;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Reads the body as text, stopping past the size limit. */
async function readBody(request: Request): Promise<string> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > feedbackLimits.body * 4) throw new FeedbackInputError("The request is too large.", 413);
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
    if (text.length > feedbackLimits.body) {
      await reader.cancel();
      throw new FeedbackInputError("The request is too large.", 413);
    }
  }
  return text + decoder.decode();
}

function checkPerson(p: unknown): FeedbackPerson | undefined {
  if (p === null || p === undefined) return undefined;
  if (!isObject(p) || typeof p.id !== "string" || p.id === "" || p.id.length > 200) throw new Error("identify must return { id, name?, reviewer? } with an id of up to 200 characters, or null.");
  return { id: p.id, ...(typeof p.name === "string" && p.name ? { name: p.name.slice(0, 200) } : {}), reviewer: p.reviewer === true };
}

/** Reads what the store gave back; a report Reviewist can't read is left out of lists. */
function readable(stored: unknown[], onError: (e: unknown) => void): Report[] {
  const out: Report[] = [];
  for (const s of stored) {
    try {
      out.push(readReport(s));
    } catch (e) {
      onError(e);
    }
  }
  return out;
}

/** The feedback route. Mount it on one path, such as `/api/feedback`, for GET and POST. */
export function feedbackHandler(options: FeedbackHandlerOptions): (request: Request) => Promise<Response> {
  const { store, identify } = options;
  const onError = options.onError ?? ((e: unknown) => console.error("[reviewist feedback]", e));
  const keyList = options.reviewerKey === undefined ? [] : typeof options.reviewerKey === "string" ? [options.reviewerKey] : [...options.reviewerKey];
  for (const k of keyList) {
    if (typeof k !== "string" || k.length < reviewerKeyMin) throw new Error(`reviewerKey must be at least ${reviewerKeyMin} characters. Make one with: reviewist live key`);
  }
  const keys = Promise.all(keyList.map(digest));

  /** The reviewer key's reviewer, the developer's `identify`, or a 401 for a wrong key. */
  async function whoIs(request: Request): Promise<{ person: FeedbackPerson | undefined; byKey: boolean }> {
    const auth = request.headers.get("authorization") ?? "";
    const bearer = /^Bearer\s+(\S+)$/i.exec(auth)?.[1];
    if (keyList.length && bearer?.startsWith("rvk_")) {
      if (!(await keyMatches(bearer, await keys))) throw new FeedbackInputError("That reviewer key isn't right.", 401);
      return { person: reviewistReviewer, byKey: true };
    }
    return { person: checkPerson(await identify(request)), byKey: false };
  }

  const view = (person: FeedbackPerson, report: Report) => (person.reviewer ? forReviewer(report) : forUser(report));

  /** The report, if this person may see it. Someone else's report reads as missing, so ids can't be probed. */
  async function reportFor(person: FeedbackPerson, id: string): Promise<Report> {
    const stored = await store.get(id);
    if (stored === undefined || stored === null) throw new FeedbackInputError("There's no such report.", 404);
    const report = readReport(stored);
    if (!person.reviewer && (report.from === "developer" || report.user.id !== person.id)) throw new FeedbackInputError("There's no such report.", 404);
    return report;
  }

  async function get(person: FeedbackPerson, url: URL): Promise<Response> {
    const id = url.searchParams.get("id");
    if (id !== null) {
      return json({ report: view(person, await reportFor(person, parseId(id))) });
    }
    const all = url.searchParams.get("view") === "all";
    if (all && !person.reviewer) throw new FeedbackInputError("Only reviewers can see every report.", 403);
    const reports = readable(await store.list(all ? {} : { userId: person.id }), onError)
      // A store that doesn't filter by user still can't show anyone else's reports.
      // A developer note is never a user's, whatever id the developer's `identify` gives.
      .filter((r) => all || (r.from === "user" && r.user.id === person.id))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return json({ reports: reports.map((r) => view(person, r)) });
  }

  async function post(person: FeedbackPerson, request: Request, byKey: boolean): Promise<Response> {
    const type = request.headers.get("content-type") ?? "";
    if (!/^application\/json\b/i.test(type)) throw new FeedbackInputError("Send JSON.", 415);
    let body: unknown;
    try {
      body = JSON.parse(await readBody(request));
    } catch (e) {
      if (e instanceof FeedbackInputError) throw e;
      throw new FeedbackInputError("The body isn't valid JSON.");
    }
    if (!isObject(body)) throw new FeedbackInputError("The body must be an object.");

    switch (body.action) {
      case "send": {
        // Only Reviewist, with the reviewer key, sends code detail; an app user never can.
        if (!byKey && body.developer !== undefined) throw new FeedbackInputError("developer is only taken with the reviewer key.", 403);
        const input = parseSend(body);
        const report: NewReport = {
          schemaVersion: reportSchemaVersion,
          kind: input.kind,
          from: byKey ? "developer" : "user",
          text: input.text,
          status: "New",
          user: { id: person.id, ...(person.name ? { name: person.name } : {}) },
          createdAt: new Date().toISOString(),
          ...input.capture,
          ...(byKey ? input.developer : {}),
          replies: [],
        };
        const id = String(await store.create(report));
        return json({ report: view(person, { ...report, id }) }, 201);
      }
      case "reply": {
        const input = parseReply(body);
        if (!person.reviewer && input.visibility === "internal") throw new FeedbackInputError("Only reviewers can write internal replies.", 403);
        if (person.reviewer && !input.visibility) throw new FeedbackInputError("Say whether the reply is public or internal.");
        const report = await reportFor(person, input.id);
        // A reviewer replying is the developer's side, even on a report of their own.
        // Reviewist, with the reviewer key, says who wrote it: the developer, or an agent on the PC.
        const by = byKey && typeof body.by === "string" && body.by.trim() && body.by.length <= 100 ? body.by.trim() : undefined;
        const asAgent = byKey && body.author === "agent";
        if (byKey && body.author !== undefined && !(replyAuthors as readonly unknown[]).includes(body.author)) throw new FeedbackInputError("author must be developer or agent.");
        if (asAgent && input.visibility !== "internal") throw new FeedbackInputError("An agent's replies are internal.");
        const reply: ReportReply = {
          by: by ?? person.name ?? person.id,
          at: new Date().toISOString(),
          text: input.text,
          author: asAgent ? "agent" : person.reviewer ? "developer" : "user",
          visibility: person.reviewer ? (input.visibility ?? "internal") : "public",
        };
        await store.reply(report.id, reply);
        return json({ report: view(person, { ...report, replies: [...report.replies, reply] }) });
      }
      case "status": {
        if (!person.reviewer) throw new FeedbackInputError("Only reviewers can change a report's status.", 403);
        const input = parseStatus(body);
        const report = await reportFor(person, input.id);
        await store.setStatus(report.id, input.status);
        return json({ report: view(person, { ...report, status: input.status }) });
      }
      default:
        throw new FeedbackInputError("action must be send, reply or status.");
    }
  }

  return async (request: Request) => {
    try {
      // A page on another site can't act for the signed-in user.
      if (request.headers.get("sec-fetch-site") === "cross-site") throw new FeedbackInputError("Requests from other sites aren't taken.", 403);
      if (request.method !== "GET" && request.method !== "POST") {
        const r = json({ error: "Use GET or POST." }, 405);
        r.headers.set("allow", "GET, POST");
        return r;
      }
      const { person, byKey } = await whoIs(request);
      if (!person) throw new FeedbackInputError("Sign in to send feedback.", 401);
      return request.method === "GET" ? await get(person, new URL(request.url)) : await post(person, request, byKey);
    } catch (e) {
      if (e instanceof FeedbackInputError) return json({ error: e.message }, e.status);
      onError(e);
      if (e instanceof ReportError) return json({ error: "A saved report can't be read." }, 500);
      return json({ error: "Something went wrong saving or reading feedback." }, 500);
    }
  };
}
