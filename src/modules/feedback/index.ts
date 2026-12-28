/**
 * Public API of the feedback module inside Reviewist: the report shape and the store shape. The
 * package's own entries are `server.ts` (the developer's server) and `client.ts` (the browser).
 */
export * from "./shared.ts";
export type { FeedbackStore, StoredReport } from "./store.ts";
