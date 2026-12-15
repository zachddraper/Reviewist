/**
 * Public API of the feedback module inside Reviewist: the report shape, for the Live tab
 * (v1.1 step 5). The package's own entries are `server.ts` (the developer's server) and, from
 * step 2, the browser part.
 */
export * from "./shared.ts";
export type { FeedbackStore, StoredReport } from "./store.ts";
