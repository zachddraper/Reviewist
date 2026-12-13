/**
 * Public API of the inbox module, on the PC: the full inbox on its own port, and the notes
 * list in the app's pages through the gateway. The browser code is in client/: the in-app
 * list and Show me (`client.ts`, bundled into the overlay) and the full inbox page (`client/page/`).
 */
export { appNoteRoutes, badgeData, lastNoteNumber, samePagePath } from "./app-routes.ts";
export { replyName } from "./note-api.ts";
export type { AppScope } from "./note-api.ts";
export { markedFile, mayBeOutdated } from "./outdated.ts";
export { appApi, showKey, showPath } from "./paths.ts";
export { inboxData, pageBundleUrl, startInbox } from "./server.ts";
export type { Inbox } from "./server.ts";
export type { BadgeData, InboxApp, InboxData, NoteSummary, NoteView } from "./types.ts";
