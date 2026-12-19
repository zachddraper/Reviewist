/**
 * The checks on everything the browser sends to the feedback route, where it enters. Same
 * rules and limits as notes. Shared by the browser and the server; uses neither Node nor the DOM.
 */
import { CaptureError, limits, parseDevice, parseMark, parsePageError, parsePagePath, parseScreenshot, type PageError } from "../capture/shared.ts";
import { isStatus, isVisibility, type Mark, type NoteStatus, statuses, type Visibility } from "../notes/shared.ts";
import { type DeveloperDetail, isReportKind, type ReportKind } from "./report.ts";

export const feedbackLimits = {
  /** Same as a note's text. */
  text: 20_000,
  appVersion: 100,
  errors: 10,
  id: 200,
  /** Developer detail, in characters: the same as a note's. */
  html: limits.html,
  codeLocation: 4000,
  snippet: 20_000,
  snippetLanguage: 20,
  /** The whole request body, in characters: a screenshot and the rest. */
  body: limits.screenshot + 1_000_000,
} as const;

/** What the browser captures with a report. Every part is optional. */
export type ReportCapture = {
  page?: string;
  device?: string;
  appVersion?: string;
  mark?: Mark;
  /** A JPEG as a data address. */
  screenshot?: string;
  errors?: PageError[];
};

export type SendInput = { kind: ReportKind; text: string; capture: ReportCapture; developer?: DeveloperDetail };
export type ReplyInput = { id: string; text: string; visibility?: Visibility };
export type StatusInput = { id: string; status: NoteStatus };

/** A request the feedback route can't take. `status` is the HTTP status to answer with. */
export class FeedbackInputError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Turns a capture check's error into an input error. */
function checked<T>(run: () => T): T {
  try {
    return run();
  } catch (e) {
    if (e instanceof CaptureError) throw new FeedbackInputError(e.message);
    throw e;
  }
}

function words(v: unknown, name: string): string {
  if (typeof v !== "string") throw new FeedbackInputError(`${name} must be text.`);
  if (v.trim() === "") throw new FeedbackInputError(`${name} is empty.`);
  if (v.length > feedbackLimits.text) throw new FeedbackInputError(`${name} can be at most ${feedbackLimits.text} characters.`);
  return v;
}

/** A report's id: what a store gives, such as an issue number or a database key. */
export function parseId(v: unknown): string {
  if (typeof v === "number" && Number.isSafeInteger(v) && v >= 0) return String(v);
  if (typeof v !== "string" || !/^[A-Za-z0-9_.:-]+$/.test(v) || v.length > feedbackLimits.id) throw new FeedbackInputError("id isn't a report id.");
  return v;
}

export function parseCapture(v: unknown): ReportCapture {
  if (v === undefined || v === null) return {};
  if (!isObject(v)) throw new FeedbackInputError("capture must be an object.");
  return checked(() => {
    const out: ReportCapture = {};
    const page = parsePagePath(v.page, "capture.page", false);
    const device = parseDevice(v.device, "capture.device", false);
    if (page) out.page = page;
    if (device) out.device = device;
    if (v.appVersion !== undefined && v.appVersion !== null && v.appVersion !== "") {
      if (typeof v.appVersion !== "string" || v.appVersion.length > feedbackLimits.appVersion) {
        throw new FeedbackInputError(`capture.appVersion must be text of at most ${feedbackLimits.appVersion} characters.`);
      }
      out.appVersion = v.appVersion;
    }
    if (v.mark !== undefined && v.mark !== null) out.mark = parseMark(v.mark, "capture.mark");
    const screenshot = parseScreenshot(v.screenshot, "capture.screenshot");
    if (screenshot) out.screenshot = screenshot;
    if (v.errors !== undefined && v.errors !== null) {
      if (!Array.isArray(v.errors)) throw new FeedbackInputError("capture.errors must be a list.");
      if (v.errors.length > feedbackLimits.errors) throw new FeedbackInputError(`capture.errors has more than ${feedbackLimits.errors} errors.`);
      if (v.errors.length) out.errors = v.errors.map((e, i) => parsePageError(e, `capture.errors[${i}]`));
    }
    // The live app never sends marked HTML, code location or snippet.
    for (const key of ["html", "components", "codeLocation", "snippet"]) {
      if (v[key] !== undefined) throw new FeedbackInputError(`capture.${key} isn't taken from a live app.`);
    }
    return out;
  });
}

/**
 * The code detail of a developer note (decision 0036). Only the reviewer key may send it; the
 * route refuses it from anyone else before this runs.
 */
export function parseDeveloperDetail(v: unknown): DeveloperDetail {
  if (v === undefined || v === null) return {};
  if (!isObject(v)) throw new FeedbackInputError("developer must be an object.");
  const out: DeveloperDetail = {};
  for (const key of Object.keys(v)) {
    if (key !== "html" && key !== "codeLocation" && key !== "snippet" && key !== "snippetLanguage") throw new FeedbackInputError(`developer.${key} isn't taken.`);
    const value = v[key];
    if (value === undefined || value === null || value === "") continue;
    const max = feedbackLimits[key];
    if (typeof value !== "string" || value.length > max) throw new FeedbackInputError(`developer.${key} must be text of at most ${max} characters.`);
    if (key === "snippetLanguage" && !/^[A-Za-z0-9+#-]+$/.test(value)) throw new FeedbackInputError("developer.snippetLanguage must be a language name, such as tsx.");
    out[key] = value;
  }
  return out;
}

export function parseSend(v: Record<string, unknown>): SendInput {
  if (!isReportKind(v.kind)) throw new FeedbackInputError("kind must be bug or change.");
  const out: SendInput = { kind: v.kind, text: words(v.text, "text"), capture: parseCapture(v.capture) };
  if (v.developer !== undefined && v.developer !== null) out.developer = parseDeveloperDetail(v.developer);
  return out;
}

export function parseReply(v: Record<string, unknown>): ReplyInput {
  const out: ReplyInput = { id: parseId(v.id), text: words(v.text, "text") };
  if (v.visibility !== undefined) {
    if (!isVisibility(v.visibility)) throw new FeedbackInputError("visibility must be public or internal.");
    out.visibility = v.visibility;
  }
  return out;
}

export function parseStatus(v: Record<string, unknown>): StatusInput {
  if (!isStatus(v.status)) throw new FeedbackInputError(`status must be one of: ${statuses.join(", ")}.`);
  return { id: parseId(v.id), status: v.status };
}
