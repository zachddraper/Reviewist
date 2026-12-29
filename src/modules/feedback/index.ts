/**
 * Public API of the feedback module inside Reviewist: the report shape, the store shape and
 * the report rules that every way in shares. The package's own entries are `server.ts` (the
 * developer's server) and `client.ts` (the browser).
 */
export * from "./shared.ts";
export type { FeedbackStore, StoredReport } from "./store.ts";
export { checkPerson, reportRules } from "./rules.ts";
export type { FeedbackPerson, ReportRules } from "./rules.ts";
