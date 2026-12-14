# 0015: The bigger notes panel
- **Status:** accepted
- **Date:** 2026-12-14
- **Decided by:** the owner

Replaces the "Notes list size" row of [0007](0007-inbox.md) and narrows its "Space with the list
open" row; the rest of 0007 stands.

## Decision
| Topic | Choice | Why |
|---|---|---|
| Notes panel in the app | There is no 320 px view. The panel always opens a third of the screen wide (at least 320 px) and 70% of its height, as far as there's room, on Reviewist's button like a popover: above it, or below it when the button is in the top half. It grows out of the button and shrinks back into it | The owner: the list and an open note in one bigger box by default; full screen was too much (2026-12-14) |
| Layout, wide panel (720 px and up, so screens about 2160 px wide) | The list (tabs, then the notes) in a 300 px column on the left and the open note filling the rest, in a bordered box. Each scrolls on its own. The first note opens when the panel opens, highlighted in the list; picking another swaps it. Changing tabs or closing a note opens the first note of the list shown. Opening the panel on a given note (after a new mark is added, or from a Show me card) shows that one | Like the list-and-detail layout the owner showed |
| Layout, narrower panel | The list fills the panel; tapping a note opens it full screen with "‹ Notes" and its ID in the header | No room for two columns |
| Space with the panel open | When the panel is wide a note is always open, so Space adds a new mark to it (0007's "Space with a note open"). Space closes the panel and starts marking when the list is shown with no note open | Follows from the first note opening by itself |
| Full inbox on the PC | Replaced by [0016](0016-inbox-list-and-note.md). With a note open, the table narrows to ID, Note and Status (at most 440 px) and the note fills the rest of the width and the window's height, scrolling inside. Closing the note brings the full table back | The owner asked for the same in the inbox |
| Screenshots | Clicking a screenshot, in the notes panel, a Show me card or the full inbox, opens it in a popup over everything, fitted to the screen. It closes with ×, Escape (which closes only the popup) or a click or tap outside the picture; "Open in new tab" is in the popup | The owner: a screenshot opened in a new tab left no way back on the phone (2026-12-14) |
