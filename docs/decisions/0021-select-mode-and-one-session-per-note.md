# 0021: Select mode in the notes panel, and one agent session per note
- **Status:** accepted
- **Date:** 2026-12-14
- **Decided by:** the owner, in review of the notes panel

Supersedes the checkboxes for choosing several notes in [0018](0018-notes-panel-is-the-only-inbox.md)
and "Sending starts a new session … for the chosen note or notes" in [0010](0010-agents.md). The rest stands.

## Decision
| Topic | Choice | Why |
|---|---|---|
| Choosing several notes | No checkboxes. A link-style **Select** turns select mode on and becomes **Cancel**. In select mode a click selects one note, Ctrl or Cmd+click adds or removes one, Shift+click selects a range, Ctrl or Cmd+A selects all, and a drag inside the list draws a box that selects the notes it touches. One link beside Cancel reads **Select all**, and **Deselect all** in the same spot once every note is selected (so the pointer needn't move). Esc leaves select mode. On a phone a tap adds or removes a note | The usual desktop selection, without a column of checkboxes |
| Sending several | One session per note, each in its own worktree | Notes are separate fixes; one session each keeps them apart |
| How many at once | At most `agents.maxRunning` sessions work at once (default 5); the rest wait as **Queued** and start as others finish or stop, also with no panel open. 0 means no limit. Set it with `reviewist settings set agents.maxRunning N` until there is a settings screen | Sending many notes shouldn't start many sessions at once; the limit is the user's to change |
| Stopping a queued session | Stop cancels it before it starts | - |
