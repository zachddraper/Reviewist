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
