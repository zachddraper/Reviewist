# 0016: The inbox as a list and a note
- **Status:** replaced by [0018](0018-notes-panel-is-the-only-inbox.md) (the full inbox was removed)
- **Date:** 2026-12-14
- **Decided by:** the owner (approved the Figma design)

Changes how the full inbox on the PC looks; what it can do is unchanged ([0007](0007-inbox.md)).
Replaces 0015's "Full inbox on the PC" row.

## Decision
| Topic | Choice | Why |
|---|---|---|
| Layout | Two cards side by side filling the window: the notes on the left (340 to 420 px), the open note on the right. "Choose a note." when none is open. Each scrolls on its own. Under 900 px wide they stack | The list-and-detail look the owner showed |
| The list | Search, then status chips with counts (All, and each status with notes; the counts follow the other filters), then small app, version, tag and order menus. Notes are grouped by status, each row with its title, a line of ID, app, tags, page and version, and the status as a coloured pill. A checkbox on each row and a choose-all line for Send and Copy prompt | Replaces the table; the order menu (Newest first, Oldest first, Title, App, Version, Tags) replaces sorting by column |
| The note | Title, a line of ID, app, version and commit, the status pill and ×. The note's text in a tinted box headed by its tags, page and device. Then the actions in one row, the screenshot, error, code location and replies as before | Same look as the reference |
