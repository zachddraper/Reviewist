/**
 * What a report from a live app is, and how a saved one is read back. Shared by the browser,
 * the developer's server and Reviewist, so it uses neither Node nor the DOM.
 *
 * A report is kept by the developer's own store exactly as Reviewist gives it, with its
 * `schemaVersion`. Reviewist reads every saved report through `readReport`, which upgrades
 * older shapes step by step, so a newer Reviewist never needs the developer to change or clean
 * up what they saved.
 */
import type { PageError } from "../capture/shared.ts";
import { type AuthorKind, isAuthorKind, isStatus, isVisibility, type Mark, type NoteStatus, type Reply, type Visibility } from "../notes/shared.ts";

/** The shape this version of Reviewist writes. Raise it, and add an upgrade below, when it changes. */
export const reportSchemaVersion = 2;

export const reportKinds = ["bug", "change"] as const;
export type ReportKind = (typeof reportKinds)[number];

/** Who sent a report: an app user, or the developer through Reviewist with the reviewer key (decision 0036). */
export const reportSenders = ["user", "developer"] as const;
export type ReportSender = (typeof reportSenders)[number];

/**
 * The code detail a developer note carries, as Reviewist captured it on the developer's PC.
 * Never taken from an app user. Data: shown as text, never run.
 */
export type DeveloperDetail = {
  /** The marked item's HTML, trimmed and without password fields. */
  html?: string;
  codeLocation?: string;
  snippet?: string;
  /** Language of the snippet, such as tsx. */
  snippetLanguage?: string;
};

export const developerDetailKeys = ["html", "codeLocation", "snippet", "snippetLanguage"] as const;

/** The statuses an app user sees. */
export const userStatuses = ["New", "Being looked at", "Fixed", "Won't do"] as const;
export type UserStatus = (typeof userStatuses)[number];

/** A reply on a report: a note reply that always says who wrote it and who sees it. */
export type ReportReply = Pick<Reply, "by" | "at" | "text"> & { author: AuthorKind; visibility: Visibility };

export type Report = {
  schemaVersion: typeof reportSchemaVersion;
  /** Given by the store. */
  id: string;
  kind: ReportKind;
  /**
   * `developer`: a note the developer sent from Reviewist with the reviewer key. Only reviewers
   * see it, and it may carry the developer detail. `user`: a report from the app's Report button.
   */
  from: ReportSender;
  /** What the user wrote. Data: shown as text, never as markup. */
  text: string;
  /** Reviewist's status, shared with notes. Users see it through `userStatusOf`. */
  status: NoteStatus;
  /** The user, as the developer's `identify` gave them. */
  user: { id: string; name?: string };
  /** ISO time it was sent. */
  createdAt: string;
  /** Path, query and hash of the page, without the address. */
  page?: string;
  /** Device, browser and window size, such as "iPhone, Safari 27.2, 390x844". */
  device?: string;
  appVersion?: string;
  /** What the user pointed at, if they did, with the item's selector. */
  mark?: Mark;
  /** A JPEG as a data address, or a link to where the store keeps it. */
  screenshot?: string;
  /** Errors the page threw shortly before the report. */
  errors?: PageError[];
  replies: ReportReply[];
} & DeveloperDetail;

/** A report before a store gives it an id. */
export type NewReport = Omit<Report, "id">;

/** A report as its user sees it: their status, and only public replies. */
export type UserReport = Omit<Report, "status"> & { status: UserStatus };

/** A report as a reviewer sees it: everything, and the status its user sees. */
export type ReviewerReport = Report & { userStatus: UserStatus };

export class ReportError extends Error {}

export function isReportKind(value: unknown): value is ReportKind {
  return typeof value === "string" && (reportKinds as readonly string[]).includes(value);
}

/** New; In progress; Ready to check and Closed show as Fixed; Won't do. */
export function userStatusOf(status: NoteStatus): UserStatus {
  switch (status) {
    case "New":
      return "New";
    case "In progress":
      return "Being looked at";
    case "Won't do":
      return "Won't do";
    default:
      return "Fixed";
  }
}

export function forUser(report: Report): UserReport {
  const rest: Report = { ...report };
  for (const k of developerDetailKeys) delete rest[k];
  return { ...rest, status: userStatusOf(report.status), replies: report.replies.filter((r) => r.visibility === "public") };
}

export function forReviewer(report: Report): ReviewerReport {
  return { ...report, userStatus: userStatusOf(report.status) };
}

type Stored = Record<string, unknown>;

/**
 * Upgrades from each older schema version to the next. A report saved without a version is
 * version 1. Add `2: (r) => ({ ...r, schemaVersion: 2, newField: ... })` when the shape changes;
 * never edit an existing step.
 */
const upgrades: Record<number, (report: Stored) => Stored> = {
  // 2 (decision 0036): every report says who sent it. Before, only app users could.
  2: (r) => ({ ...r, schemaVersion: 2, from: "user" }),
};

const isObject = (v: unknown): v is Stored => typeof v === "object" && v !== null && !Array.isArray(v);

function optionalText(r: Stored, key: string): string | undefined {
  const v = r[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string") throw new ReportError(`A saved report's ${key} isn't text.`);
  return v;
}

function readReply(value: unknown): ReportReply {
  if (!isObject(value)) throw new ReportError("A saved reply isn't an object.");
  const { by, at, text } = value;
  if (typeof by !== "string" || typeof at !== "string" || typeof text !== "string") throw new ReportError("A saved reply is missing who, when or what.");
  // Anything unclear stays internal, so it never reaches the user by mistake.
  const visibility = isVisibility(value.visibility) ? value.visibility : "internal";
  const author = isAuthorKind(value.author) ? value.author : "developer";
  return { by, at, text, author, visibility };
}

/**
 * Reads a report a store kept, upgrading it to the current shape. Throws ReportError when it
 * isn't a report, or was saved by a newer Reviewist than this one.
 */
export function readReport(stored: unknown): Report {
  if (!isObject(stored)) throw new ReportError("A saved report isn't an object.");
  let r: Stored = { ...stored };
  let version = r.schemaVersion === undefined ? 1 : r.schemaVersion;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) throw new ReportError("A saved report has a broken schemaVersion.");
  if (version > reportSchemaVersion) throw new ReportError(`A saved report has schemaVersion ${version}; this Reviewist reads up to ${reportSchemaVersion}. Update Reviewist.`);
  while (version < reportSchemaVersion) {
    const step = upgrades[version + 1];
    if (!step) throw new ReportError(`No upgrade from schemaVersion ${version}.`);
    r = step(r);
    version += 1;
  }

  const id = r.id;
  if ((typeof id !== "string" && typeof id !== "number") || String(id) === "") throw new ReportError("A saved report has no id.");
  if (!isReportKind(r.kind)) throw new ReportError("A saved report's kind isn't bug or change.");
  if (!(reportSenders as readonly unknown[]).includes(r.from)) throw new ReportError("A saved report's from isn't user or developer.");
  if (typeof r.text !== "string") throw new ReportError("A saved report has no text.");
  if (!isStatus(r.status)) throw new ReportError("A saved report's status isn't one Reviewist knows.");
  const user = r.user;
  if (!isObject(user) || typeof user.id !== "string" || user.id === "") throw new ReportError("A saved report has no user id.");
  if (typeof r.createdAt !== "string") throw new ReportError("A saved report has no time.");
  const replies = r.replies === undefined || r.replies === null ? [] : r.replies;
  if (!Array.isArray(replies)) throw new ReportError("A saved report's replies aren't a list.");
  const errors = r.errors;
  if (errors !== undefined && errors !== null && !Array.isArray(errors)) throw new ReportError("A saved report's errors aren't a list.");

  const out: Report = {
    schemaVersion: reportSchemaVersion,
    id: String(id),
    kind: r.kind,
    from: r.from as ReportSender,
    text: r.text,
    status: r.status,
    user: { id: user.id, ...(typeof user.name === "string" && user.name ? { name: user.name } : {}) },
    createdAt: r.createdAt,
    replies: replies.map(readReply),
  };
  const page = optionalText(r, "page");
  const device = optionalText(r, "device");
  const appVersion = optionalText(r, "appVersion");
  const screenshot = optionalText(r, "screenshot");
  if (page) out.page = page;
  if (device) out.device = device;
  if (appVersion) out.appVersion = appVersion;
  if (screenshot) out.screenshot = screenshot;
  if (isObject(r.mark)) out.mark = r.mark as Mark;
  // Only a developer note keeps code detail; on a user's report it would be something forged.
  if (out.from === "developer") {
    for (const key of developerDetailKeys) {
      const v = optionalText(r, key);
      if (v) out[key] = v;
    }
  }
  if (Array.isArray(errors) && errors.length) out.errors = errors.filter((e): e is PageError => isObject(e) && typeof e.message === "string");
  return out;
}
