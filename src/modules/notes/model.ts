/** What a note is. The `NOTE.md` file in its folder is the one source of truth. */

export const statuses = ["New", "In progress", "Ready to check", "Closed", "Won't do"] as const;
export type NoteStatus = (typeof statuses)[number];

export const tags = ["Bug", "Idea", "Confusing", "Wording"] as const;
export type NoteTag = (typeof tags)[number];

/**
 * Who sees a reply: `public` replies reach the person who sent a report; `internal` ones only
 * the developer and agents. Shared with the feedback package's reports (v1.1).
 */
export const visibilities = ["public", "internal"] as const;
export type Visibility = (typeof visibilities)[number];

/** Who wrote a reply: the developer (or a reviewer), the app user who reported, or an agent. */
export const authorKinds = ["developer", "user", "agent"] as const;
export type AuthorKind = (typeof authorKinds)[number];

export type Reply = {
  by: string;
  /** Who wrote it. Unset means the developer. Kept in the reply's heading, such as `### Claude (agent) · …`. */
  author?: AuthorKind;
  /** Who sees it. Unset means internal: dev notes have no app user to see them. */
  visibility?: Visibility;
  /** ISO time. */
  at: string;
  text: string;
  /**
   * An agent's question or plan that waits for the developer's answer (v1.1 step 4). While it's
   * the note's last reply, the note shows "Needs you".
   */
  asks?: boolean;
  /** A new mark added to the note with this reply, from the app's pages. */
  addition?: Addition;
  /** Pictures attached to the reply, such as an agent's before and after screenshots (decision 0034). */
  screenshots?: ReplyScreenshot[];
};

/** A picture kept in the note's folder with a reply. */
export type ReplyScreenshot = {
  /** File name inside the note's folder, such as reply-1.png. */
  file: string;
  /** A short caption, such as Before. */
  caption: string;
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

export function isVisibility(value: unknown): value is Visibility {
  return typeof value === "string" && (visibilities as readonly string[]).includes(value);
}

export function isAuthorKind(value: unknown): value is AuthorKind {
  return typeof value === "string" && (authorKinds as readonly string[]).includes(value);
}

/**
 * Whether the note waits for the developer (v1.1 step 4): its last reply is an agent's question
 * or plan, and the note is still open and not Ready to check.
 */
export function needsYou(note: Pick<Note, "replies" | "status" | "archived">): boolean {
  if (note.archived || note.status === "Closed" || note.status === "Won't do" || note.status === "Ready to check") return false;
  return note.replies.at(-1)?.asks === true;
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
