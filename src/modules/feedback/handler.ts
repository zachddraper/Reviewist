/**
 * The feedback route on the developer's server: one standard `Request` in, `Response` out, so
 * it fits any framework. It checks every input where it enters and enforces who sees what:
 * a user gets only their own reports and only public replies; reviewers get everything.
 * Uses only web standards (no Node), so it also runs on edge runtimes.
 *
 * GET              the person's own reports, as a user sees them (reviewers too: it's My reports)
 * GET ?view=all    every report (reviewers only)
 * GET ?id=…        one report
 * POST {action: "send", kind, text, capture}
 * POST {action: "reply", id, text, visibility?}   users' replies are always public; a reviewer
 *                  says which, or on their own report leaves it out to reply as its sender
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
};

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
    // Without view=all this is My reports: a reviewer who also reports sees theirs as its user does.
    return json({ reports: reports.map((r) => (all ? forReviewer(r) : forUser(r))) });
  }

  async function post(person: FeedbackPerson, request: Request): Promise<Response> {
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
        const input = parseSend(body);
        const report: NewReport = {
          schemaVersion: reportSchemaVersion,
          kind: input.kind,
          from: "user",
          text: input.text,
          status: "New",
          user: { id: person.id, ...(person.name ? { name: person.name } : {}) },
          createdAt: new Date().toISOString(),
          ...input.capture,
          replies: [],
        };
        const id = String(await store.create(report));
        return json({ report: view(person, { ...report, id }) }, 201);
      }
      case "reply": {
        const input = parseReply(body);
        if (!person.reviewer && input.visibility === "internal") throw new FeedbackInputError("Only reviewers can write internal replies.", 403);
        const report = await reportFor(person, input.id);
        // A reviewer who names a visibility replies as the developer, even on a report of their own.
        // Without one they're answering their own report from My reports, as its sender.
        const asDeveloper = !!person.reviewer && input.visibility !== undefined;
        if (person.reviewer && !asDeveloper && (report.from !== "user" || report.user.id !== person.id)) throw new FeedbackInputError("Say whether the reply is public or internal.");
        const reply: ReportReply = {
          by: person.name ?? person.id,
          at: new Date().toISOString(),
          text: input.text,
          author: asDeveloper ? "developer" : "user",
          visibility: input.visibility ?? "public",
        };
        await store.reply(report.id, reply);
        const updated = { ...report, replies: [...report.replies, reply] };
        return json({ report: asDeveloper ? forReviewer(updated) : forUser(updated) });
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
      const person = checkPerson(await identify(request));
      if (!person) throw new FeedbackInputError("Sign in to send feedback.", 401);
      return request.method === "GET" ? await get(person, new URL(request.url)) : await post(person, request);
    } catch (e) {
      if (e instanceof FeedbackInputError) return json({ error: e.message }, e.status);
      onError(e);
      if (e instanceof ReportError) return json({ error: "A saved report can't be read." }, 500);
      return json({ error: "Something went wrong saving or reading feedback." }, 500);
    }
  };
}
