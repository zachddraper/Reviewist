/** What a note is. The `NOTE.md` file in its folder is the one source of truth. */

export const statuses = ["New", "In progress", "Ready to check", "Closed", "Won't do"] as const;
export type NoteStatus = (typeof statuses)[number];

export const tags = ["Bug", "Idea", "Confusing", "Wording"] as const;
export type NoteTag = (typeof tags)[number];

export type Reply = {
  by: string;
  /** ISO time. */
  at: string;
  text: string;
  /** A new mark added to the note with this reply, from the app's pages. */
  addition?: Addition;
};

/** A mark added to an existing note: where it was made and what it showed. */
export type Addition = {
  page?: string;
  device?: string;
  mark?: Mark;
  codeLocation?: string;
  /** File name inside the note's folder, such as screenshot-2.jpg. */
  screenshot?: string;
};

/** Where a note was marked on the page, in page pixels, so it can be shown again. */
export type Mark = {
  kind: "item" | "box";
  x: number;
  y: number;
  width: number;
  height: number;
  /** The window's size when it was marked, such as 390x844. */
  viewport: string;
  /** A CSS selector for the marked item. */
  selector?: string;
};

export type NoteFields = {
  /** Short description; the note's title. */
  title: string;
  tags: NoteTag[];
  page?: string;
  appVersion?: string;
  commit?: string;
  /** Device, browser and window size, such as "iPhone, Safari 27.2, 390x844". */
  device?: string;
  mark?: Mark;
  /** What the person wrote. */
  text: string;
  codeLocation?: string;
  snippet?: string;
  /** Language of the snippet, such as tsx, for its code fence. */
  snippetLanguage?: string;
  /** The marked item's HTML, trimmed and without password fields. */
  html?: string;
  /** File name inside the note's folder. */
  screenshot?: string;
  /** An error the note was saved from: its kind and message, then its stack (step 6). */
  error?: string;
  /** The GitHub issue made from this note, by its address (step 6). */
  issue?: string;
};

export type Note = NoteFields & {
  id: string;
  status: NoteStatus;
  replies: Reply[];
  /** Absolute path of the note's folder. */
  folder: string;
  archived: boolean;
};

/** A note folder whose `NOTE.md` can't be read. It is flagged and never overwritten. */
export type UnreadableNote = {
  id: string;
  folder: string;
  archived: boolean;
  problem: string;
};

export function isStatus(value: unknown): value is NoteStatus {
  return typeof value === "string" && (statuses as readonly string[]).includes(value);
}

export function isTag(value: unknown): value is NoteTag {
  return typeof value === "string" && (tags as readonly string[]).includes(value);
}

/** Finds a status or tag typed in any case, such as "ready to check". */
export function matchStatus(text: string): NoteStatus | undefined {
  return statuses.find((s) => s.toLowerCase() === text.trim().toLowerCase());
}

export function matchTag(text: string): NoteTag | undefined {
  return tags.find((t) => t.toLowerCase() === text.trim().toLowerCase());
}

/**
 * The status the inbox shows. A note set to Closed by editing its file, without being moved
 * to the archive, shows as Ready to check: only the owner closes notes.
 */
export function shownStatus(note: Pick<Note, "status" | "archived">): NoteStatus {
  return note.status === "Closed" && !note.archived ? "Ready to check" : note.status;
}
