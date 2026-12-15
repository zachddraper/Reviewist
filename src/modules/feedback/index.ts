/**
 * Public API of the feedback module inside Reviewist: the report shape, and the route
 * calls and stores the Live tab reads with (v1.1 step 5). The package's own entries are `server.ts` (the developer's server) and, from
 * step 2, the browser part.
 */
export * from "./shared.ts";
export type { FeedbackStore, StoredReport } from "./store.ts";
// Reviewist's Live tab reads a live app's reports through its route, or GitHub issues (v1.1 step 5).
export { feedbackApi, FeedbackError } from "./api.ts";
export type { FeedbackApi, FeedbackReport } from "./api.ts";
export { feedbackHandler } from "./handler.ts";
export { githubIssuesStore } from "./github-store.ts";
