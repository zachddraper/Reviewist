/** What the full inbox's issue preview is given. Shared by the PC and the inbox page. */
export type IssuePreview = {
  note: string;
  title: string;
  body: string;
  /** "owner/name", when the project's git remote is on GitHub. */
  repo?: string;
  /** Why there's no repository to post to. */
  problem?: string;
  /** GitHub's command-line tool: ready to post, not installed, or not signed in. */
  gh: "ready" | "missing" | "signed-out";
  /** The note has a screenshot, for Copy screenshot. */
  screenshot: boolean;
  /** The issue already made from this note. */
  issue?: string;
};
