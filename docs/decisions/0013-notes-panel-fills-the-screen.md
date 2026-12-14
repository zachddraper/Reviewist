# 0013: The notes panel fills the screen
- **Status:** accepted
- **Date:** 2026-12-14
- **Decided by:** the owner

Replaces the "Notes list size" row of [0007](0007-inbox.md) and narrows its "Space with the list
open" row; the rest of 0007 stands.

## Decision
| Topic | Choice | Why |
|---|---|---|
| Notes panel in the app | There is no small view. The panel always opens filling the screen above Reviewist's button (below it when the button is in the top half), 9 px from the edges, and still grows out of the button and shrinks back into it | The owner: an open note should take up the whole area, and that should simply be the default |
| Layout, wide screens (720 px and up) | The list (tabs, then the notes) in a 300 px column on the left and the open note filling the rest, in a bordered box. Each scrolls on its own. The first note opens when the panel opens, highlighted in the list; picking another swaps it. Changing tabs or closing a note opens the first note of the list shown. Opening the panel on a given note (after a new mark is added, or from a Show me card) shows that one | Like the list-and-detail layout the owner showed |
| Layout, narrow screens | The list fills the panel; tapping a note opens it full screen with "‹ Notes" and its ID in the header | No room for two columns on a phone |
| Space with the panel open | On a wide screen a note is always open, so Space adds a new mark to it (0007's "Space with a note open"). Space closes the panel and starts marking only on a narrow screen with no note open | Follows from the first note opening by itself |
| Full inbox on the PC | With a note open, the table narrows to ID, Note and Status (at most 440 px) and the note fills the rest of the width and the window's height, scrolling inside. Closing the note brings the full table back | The owner asked for the same in the inbox |
