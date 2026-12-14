/** The state of release updates. The notes panel gets only current, install and available. */
export type UpdateState = {
  /** The version running now. */
  current: string;
  /** How this Reviewist was installed: a release can be updated in place; a git checkout can't. */
  install: "release" | "checkout";
  /** The `updates.check` setting. */
  checking: boolean;
  checkedAt?: string;
  /** A newer release, unless it was skipped. */
  available?: { version: string; notes: string; page?: string };
  /** An Update is running now. */
  installing: boolean;
  /** How the last Update went, while it's news: shown once the page has it. */
  result?: { ok: boolean; text: string; version?: string };
};
