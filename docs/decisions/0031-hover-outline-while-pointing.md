# 0031: Pointing outlines the item under the mouse before a click
- **Status:** accepted
- **Date:** 2026-12-16
- **Decided by:** the owner (2026-12-16): add a hover highlight to the overlay's mark mode and the Report flow's pointing alike; it may look lifted off the page, but only if it works for any app's code

Adds to [0030](0030-one-capture-core.md); nothing is superseded.

## Decision
On a screen with a mouse (`(hover: hover) and (pointer: fine)`), `capture`'s `pointer` outlines
the item under the mouse while pointing, so people see what a click will pick. Both the
overlay's mark mode and the feedback package's `pointAt` (and so the template's Report sheet)
get it from that one place.

- **Look** (Figma, "Pointing on desktop" on the Overlay page): 2 px #e5484d outline, 8% red
  fill, radius 10, and a soft shadow so the item looks lifted. It lands 3 px outside the item
  and grows to 5 px over 120 ms (no motion with reduced motion on).
- **Never touches the app.** The outline is Reviewist's own element on the shield, above the
  page. The app's elements, classes and styles are not changed, moved or cloned, so it works
  with any app's code. Lifting the real element (moving or scaling it) was not done for that reason.
- Hidden while the mouse is pressed or a box is dragged, while a note is written, and when the
  mouse leaves the shield. Follows the page when it scrolls. Never shown on touch screens.
- `pointer({ hover: false })` turns it off.
