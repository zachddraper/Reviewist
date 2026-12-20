/**
 * Public API of the inbox module: the notes panel in the app's pages, through the gateway. The
 * browser code is in client/: the panel and Show me (`client.ts`, bundled into the overlay).
 * There's no separate inbox page on the PC any more (decision 0018).
 */
export { appNoteRoutes, badgeData, lastNoteNumber, samePagePath } from "./app-routes.ts";
export { replyName } from "./note-api.ts";
export type { AppScope } from "./note-api.ts";
export { markedFile, mayBeOutdated } from "./outdated.ts";
export { appApi, showKey, showPath } from "./paths.ts";
export type { BadgeData, InboxApp, InboxData, NoteSummary, NoteView } from "./types.ts";
// The Live tab (v1.1 step 5): the live app's reports, read through its feedback route.
export { liveProblem, liveReader, liveSourceOf, screenshotOf } from "./live-api.ts";
export type { LiveReader } from "./live-api.ts";
export { forgetLiveList } from "./live-routes.ts";
export { forgetReviewerKey, isReviewerKey, LiveError, newReviewerKey, parseSource, readReviewerKey, saveReviewerKey, sourceLabel } from "./live-source.ts";
export type { LiveSource } from "./live-source.ts";
// Setting up Live (decision 0037): `reviewist setup` and `reviewist live set`.
export { feedbackMissing, feedbackUse, findReviewerKey, isAppItself, keyInEnv, setUpLive, writeEnvKey } from "./live-setup.ts";
export type { FeedbackUse, FoundKey } from "./live-setup.ts";
export type { LiveList, LiveSummary, LiveView } from "./types.ts";
