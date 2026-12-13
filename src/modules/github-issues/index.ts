/**
 * Public API of the github-issues module (step 6): a GitHub issue from a note, always started
 * by hand in the full inbox, from an editable preview. Its API answers on the PC only.
 * The inbox page's dialog is in `client.ts`.
 */
export { issueBody, issueTitle, newIssueUrl } from "./body.ts";
export { createWithGh, GhError, ghState } from "./gh.ts";
export type { GhState } from "./gh.ts";
export { githubRepo, parseGithubRemote } from "./repo.ts";
export { handleIssues, issuePreview } from "./routes.ts";
export type { IssuePreview } from "./types.ts";
