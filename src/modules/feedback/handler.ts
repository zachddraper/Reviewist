/**
 * The feedback route on the developer's server: one standard `Request` in, `Response` out, so
 * it fits any framework. It reads the request and answers it; the checks and who sees what are
 * the shared report rules (`rules.ts`).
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
import { feedbackLimits, FeedbackInputError } from "./checks.ts";
import { ReportError } from "./report.ts";
import { checkPerson, type FeedbackPerson, reportRules } from "./rules.ts";
import type { FeedbackStore } from "./store.ts";

export type { FeedbackPerson };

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

/** The feedback route. Mount it on one path, such as `/api/feedback`, for GET and POST. */
export function feedbackHandler(options: FeedbackHandlerOptions): (request: Request) => Promise<Response> {
  const { store, identify } = options;
  const onError = options.onError ?? ((e: unknown) => console.error("[reviewist feedback]", e));
  const rules = reportRules({ store, onError });

  async function get(person: FeedbackPerson, url: URL): Promise<Response> {
    const id = url.searchParams.get("id");
    if (id !== null) return json({ report: await rules.read(person, id) });
    return json({ reports: await rules.list(person, { all: url.searchParams.get("view") === "all" }) });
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
      case "send":
        return json({ report: await rules.send(person, body) }, 201);
      case "reply":
        return json({ report: await rules.reply(person, body) });
      case "status":
        return json({ report: await rules.setStatus(person, body) });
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
      const person = checkPerson(await identify(request), "identify");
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
