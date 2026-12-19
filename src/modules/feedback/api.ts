/**
 * Talking to the feedback route from the browser: send, the user's own reports, replies and,
 * for reviewers, every report and its status. Uses only `fetch`, neither the DOM nor Node, so
 * it can be tested against `feedbackHandler` directly. Every input is checked here too, with
 * the same checks the route makes, so a mistake shows before anything is sent.
 */
import { FeedbackInputError, parseId, parseReply, parseSend, parseStatus, type ReportCapture } from "./checks.ts";
import type { DeveloperDetail, ReportKind, ReviewerReport, UserReport } from "./report.ts";
import type { NoteStatus, Visibility } from "../notes/shared.ts";

/** A report as the route gives it: the user's view, or a reviewer's. */
export type FeedbackReport = UserReport | ReviewerReport;

/** The route said no, or couldn't be reached. `status` is the HTTP status, or 0 when offline. */
export class FeedbackError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export type FeedbackApiOptions = {
  /** Where `feedbackHandler` is mounted. Default `/api/feedback`. */
  endpoint?: string;
  /** Headers for every request, such as an auth header your `identify` reads. Cookies go by themselves. */
  headers?: Record<string, string> | (() => Record<string, string> | Promise<Record<string, string>>);
  /** Your own `fetch`, if you need one. */
  fetch?: typeof fetch;
};

export type FeedbackApi = {
  /** With the reviewer key, `developer` adds code detail and the report is a Developer note (decision 0036). */
  send(report: { kind: ReportKind; text: string; capture?: ReportCapture; developer?: DeveloperDetail }): Promise<FeedbackReport>;
  /** The signed-in user's own reports, newest first. */
  mine(): Promise<FeedbackReport[]>;
  /** One report the signed-in user may see. */
  get(id: string): Promise<FeedbackReport>;
  /** A reply on a report. Users' replies are always public; reviewers say which. */
  reply(id: string, text: string, options?: { visibility?: Visibility; by?: string; author?: "developer" | "agent" }): Promise<FeedbackReport>;
  /** Reviewers only: every user's reports. */
  all(): Promise<ReviewerReport[]>;
  /** Reviewers only. */
  setStatus(id: string, status: NoteStatus): Promise<ReviewerReport>;
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Runs a check and turns its error into a FeedbackError, so callers handle one kind. */
function checked<T>(run: () => T): T {
  try {
    return run();
  } catch (e) {
    if (e instanceof FeedbackInputError) throw new FeedbackError(e.message, e.status);
    throw e;
  }
}

export function feedbackApi(options: FeedbackApiOptions = {}): FeedbackApi {
  const endpoint = options.endpoint ?? "/api/feedback";
  const doFetch = options.fetch ?? ((input: string, init?: RequestInit) => globalThis.fetch(input, init));

  async function call(method: "GET" | "POST", query: Record<string, string>, body?: Record<string, unknown>): Promise<Record<string, unknown>> {
    const extra = typeof options.headers === "function" ? await options.headers() : options.headers ?? {};
    const qs = new URLSearchParams(query).toString();
    let res: Response;
    try {
      res = await doFetch(qs ? `${endpoint}${endpoint.includes("?") ? "&" : "?"}${qs}` : endpoint, {
        method,
        credentials: "same-origin",
        headers: { accept: "application/json", ...(body ? { "content-type": "application/json" } : {}), ...extra },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    } catch {
      throw new FeedbackError("Feedback can't be reached. Check the connection and try again.", 0);
    }
    let data: unknown;
    try {
      data = await res.json();
    } catch {
      data = undefined;
    }
    if (!res.ok || !isObject(data)) {
      const message = isObject(data) && typeof data.error === "string" ? data.error : `Feedback answered ${res.status}.`;
      throw new FeedbackError(message, res.status);
    }
    return data;
  }

  const one = <T = FeedbackReport>(data: Record<string, unknown>): T => {
    if (!isObject(data.report)) throw new FeedbackError("Feedback answered without a report.", 500);
    return data.report as T;
  };
  const many = <T = FeedbackReport>(data: Record<string, unknown>): T[] => {
    if (!Array.isArray(data.reports)) throw new FeedbackError("Feedback answered without reports.", 500);
    return data.reports as T[];
  };

  return {
    async send(report) {
      const input = checked(() => parseSend({ kind: report.kind, text: report.text, capture: report.capture, developer: report.developer }));
      return one(await call("POST", {}, { action: "send", ...input }));
    },
    async mine() {
      return many(await call("GET", {}));
    },
    async get(id) {
      return one(await call("GET", { id: checked(() => parseId(id)) }));
    },
    async reply(id, text, opts = {}) {
      const input = checked(() => parseReply({ id, text, ...(opts.visibility ? { visibility: opts.visibility } : {}) }));
      // Who wrote it counts only with the reviewer key (Reviewist's Live tab); the route ignores it otherwise.
      const who = { ...(opts.by ? { by: opts.by } : {}), ...(opts.author ? { author: opts.author } : {}) };
      return one(await call("POST", {}, { action: "reply", ...input, ...who }));
    },
    async all() {
      return many<ReviewerReport>(await call("GET", { view: "all" }));
    },
    async setStatus(id, status) {
      const input = checked(() => parseStatus({ id, status }));
      return one<ReviewerReport>(await call("POST", {}, { action: "status", ...input }));
    },
  };
}
