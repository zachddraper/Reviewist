/**
 * The store the developer gives the feedback route: their own database, GitHub issues
 * (`githubIssuesStore`), or their own code over both. This is the developer-owned side;
 * everything else in the feedback package is Reviewist's and updates with it.
 */
import type { NoteStatus } from "../notes/shared.ts";
import type { NewReport, ReportReply } from "./report.ts";

/**
 * A report as the store kept it. Keep what `create` was given as it is (a JSON column is
 * enough), with its `schemaVersion`, and give it back unchanged: Reviewist upgrades older
 * reports when it reads them, so nothing saved ever needs cleaning up by hand.
 */
export type StoredReport = unknown;

export type FeedbackStore = {
  /** Keeps a new report and returns its id. */
  create(report: NewReport): Promise<string>;
  /** Every report, or only those of `userId` when it's given. Newest first is best. */
  list(query: { userId?: string }): Promise<StoredReport[]>;
  /** One report, or undefined when there's none with that id. */
  get(id: string): Promise<StoredReport | undefined>;
  /** Adds a reply at the end of the report's replies. */
  reply(id: string, reply: ReportReply): Promise<void>;
  setStatus(id: string, status: NoteStatus): Promise<void>;
};
