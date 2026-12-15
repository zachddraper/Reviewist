/**
 * The feedback package's server part, for the developer's own server (`reviewist/feedback/server`):
 * the feedback route, the GitHub issues store and the store shape for their own database.
 * Uses only web standards, so it runs on Node and edge runtimes alike.
 */
export { feedbackHandler } from "./handler.ts";
export type { FeedbackHandlerOptions, FeedbackPerson } from "./handler.ts";
export { githubIssuesStore } from "./github-store.ts";
export type { GithubIssuesStoreOptions } from "./github-store.ts";
export type { FeedbackStore, StoredReport } from "./store.ts";
export * from "./shared.ts";
