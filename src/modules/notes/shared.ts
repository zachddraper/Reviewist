/**
 * The notes module's shared part: what a note and a reply are. It uses neither Node nor the
 * DOM, so the feedback package can share the shape in the browser and on a developer's server.
 */
export { authorKinds, isAuthorKind, isStatus, isTag, isVisibility, matchStatus, matchTag, needsYou, shownStatus, statuses, tags, visibilities } from "./model.ts";
export type { Addition, AuthorKind, Mark, Note, NoteFields, NoteStatus, NoteTag, Reply, Visibility } from "./model.ts";
