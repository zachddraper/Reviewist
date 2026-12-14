/** Public API of the notes module: the `reviewist/` folder in each project. */
export { formatId, parseId, resolveRef } from "./ids.ts";
export { isStatus, isTag, matchStatus, matchTag, shownStatus, statuses, tags } from "./model.ts";
export type { Addition, Mark, Note, NoteFields, NoteStatus, NoteTag, Reply, UnreadableNote } from "./model.ts";
export {
  addReply,
  addToNote,
  archiveCount,
  clearArchive,
  closeNote,
  createNote,
  deleteNotesFolder,
  ensureNotesFolder,
  findNote,
  hasNotes,
  isUnreadable,
  listNotes,
  noteCount,
  NoteError,
  notesFolder,
  reopenNote,
  setIssue,
  setStatus,
} from "./store.ts";
