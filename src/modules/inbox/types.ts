/**
 * What the inbox shows of a note, as the PC sends it to a page. Shared by the PC and the
 * browser, so it holds nothing that needs Node.
 */

export type NoteSummary = {
  id: string;
  /** The app's abbreviation. */
  app: string;
  title: string;
  /** The status the inbox shows: a note closed by hand without being archived shows Ready to check. */
  status: "New" | "In progress" | "Ready to check" | "Closed" | "Won't do";
  tags: string[];
  appVersion?: string;
  page?: string;
  device?: string;
  archived: boolean;
  /** The marked file changed since the note's commit. Never changes the status. */
  outdated: boolean;
  replies: number;
  /** An agent asked something in the note and waits for the developer's answer (v1.1 step 4). */
  needsYou: boolean;
  /** Set when NOTE.md can't be read. The note is shown flagged and never changed. */
  problem?: string;
};

export type NoteView = NoteSummary & {
  text: string;
  commit?: string;
  codeLocation?: string;
  snippet?: string;
  snippetLanguage?: string;
  html?: string;
  /** The error the note was saved from, with its stack (step 6). */
  error?: string;
  /** The GitHub issue made from it (step 6). */
  issue?: string;
  /** Where it was marked, in page pixels, and a selector for the marked item. */
  mark?: { kind: "item" | "box"; x: number; y: number; width: number; height: number; viewport: string; selector?: string };
  screenshot: boolean;
  replyList: {
    by: string;
    at: string;
    text: string;
    /** Who wrote it; unset is the developer (v1.1 step 4). */
    author?: "developer" | "user" | "agent";
    /** An agent's question or plan waiting for an answer. */
    asks?: boolean;
    /** A mark added with this reply. Its screenshot is at `notes/<id>/screenshot/<file>`. */
    addition?: { page?: string; device?: string; mark?: NoteView["mark"]; codeLocation?: string; screenshot?: string };
    /** Pictures attached to the reply, such as before and after (decision 0034), at `notes/<id>/screenshot/<file>`. */
    screenshots?: { file: string; caption: string }[];
  }[];
};

export type InboxApp = {
  abbreviation: string;
  name: string;
  /** Whether the app's address answers now, so Show me can open it. */
  running: boolean;
  /** Show me opens this, followed by the note's ID. */
  showUrl?: string;
  /** Notes in the archive, for Clear archive. */
  archived: number;
};

export type InboxData = { apps: InboxApp[]; notes: NoteSummary[] };

/** What the button in the app's pages shows. */
export type BadgeData = {
  /** The panel's window: the R badge turns red while it's Live (decision 0036). */
  workspace: "dev" | "live";
  /** Open notes made since the dev server last started. */
  session: number;
  /** Every open note, to notice a change of status or a new reply. */
  notes: { id: string; status: string; replies: number }[];
  /** Open notes, and live reports (v1.1 step 5), where an agent waits for the developer's answer (v1.1 step 4). */
  needsYou: number;
};

/** A live app's report in the Live tab's list (v1.1 step 5). Its words are the app user's: data, shown as text. */
export type LiveSummary = {
  /** The id the live app's store gave it. */
  id: string;
  kind: "bug" | "change";
  /** The first line of what the user wrote. */
  title: string;
  status: NoteSummary["status"];
  /** What its user sees: New, Being looked at, Fixed, Won't do. */
  userStatus: string;
  /** The user's name, else their id. */
  user: string;
  page?: string;
  device?: string;
  createdAt: string;
  replies: number;
  /** The report's agent session waits for the developer's answer. */
  needsYou: boolean;
};

export type LiveView = LiveSummary & {
  text: string;
  appVersion?: string;
  mark?: NoteView["mark"];
  /** Whether there's a screenshot; a kept one is at `live/<id>/screenshot`, a linked one at `screenshotUrl`. */
  screenshot: boolean;
  screenshotUrl?: string;
  errors: { message: string; where?: string }[];
  replyList: { by: string; at: string; text: string; author: "developer" | "user" | "agent"; visibility: "public" | "internal" }[];
};

/** What the Live tab loads: nothing when `feedback.source` isn't set. */
export type LiveList = { source?: { label: string; kind: "route" | "github" }; reports: LiveSummary[]; error?: string };
