/**
 * What the inbox shows of a note: a summary for lists, and the whole note when it's opened.
 * Shared by the full inbox on the PC and the notes list in the app's pages.
 */
import { isUnreadable, type Note, needsYou, shownStatus, type UnreadableNote } from "../notes/index.ts";
import { mayBeOutdated } from "./outdated.ts";
import type { NoteSummary, NoteView } from "./types.ts";

export type { NoteSummary, NoteView } from "./types.ts";

export function summarize(app: string, projectDir: string, n: Note | UnreadableNote): NoteSummary {
  if (isUnreadable(n)) {
    return { id: n.id, app, title: "Can't be read", status: "New", tags: [], archived: n.archived, outdated: false, replies: 0, needsYou: false, problem: n.problem };
  }
  return {
    id: n.id,
    app,
    title: n.title,
    status: shownStatus(n),
    tags: n.tags,
    appVersion: n.appVersion,
    page: n.page,
    device: n.device,
    archived: n.archived,
    outdated: mayBeOutdated(projectDir, n),
    replies: n.replies.length,
    needsYou: needsYou(n),
  };
}

/** The whole note. In the app's pages the code and HTML are left out: the list there stays light. */
export function view(app: string, projectDir: string, n: Note, options: { inApp: boolean }): NoteView {
  return {
    ...summarize(app, projectDir, n),
    text: n.text,
    commit: n.commit,
    codeLocation: n.codeLocation,
    snippet: options.inApp ? undefined : n.snippet,
    snippetLanguage: options.inApp ? undefined : n.snippetLanguage,
    html: options.inApp ? undefined : n.html,
    error: n.error,
    issue: n.issue,
    mark: n.mark,
    screenshot: n.screenshot !== undefined,
    // What the panel shows of each reply; visibility is for reports, not dev notes.
    replyList: n.replies.map((r) => ({
      by: r.by,
      at: r.at,
      text: r.text,
      ...(r.author ? { author: r.author } : {}),
      ...(r.asks ? { asks: true } : {}),
      ...(r.addition ? { addition: r.addition } : {}),
      ...(r.screenshots?.length ? { screenshots: r.screenshots } : {}),
    })),
  };
}
