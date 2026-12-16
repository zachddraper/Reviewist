# 0030: The report flow and the overlay share one capture core
- **Status:** accepted
- **Date:** 2026-12-16
- **Decided by:** the owner (2026-12-16): the feedback template's report flow uses the same core module as Reviewist's overlay, not its own copy

Adds to [0024](0024-v1-1-feedback-and-agents.md); nothing is superseded.

## Decision
Marking and capture live once, in `capture`, and both the overlay's note flow and the feedback
package's report flow (and so the template's Report button and sheet) call it. Neither keeps its
own copy. A test fails if either reads the page or device itself.

| Part | Shared through | Stays apart, and why |
|---|---|---|
| Pointing (tap or click an item, drag or hold and drag a box, swipes scroll) | `capture`'s `pointer`; the package's `pointAt` is a thin wrapper on it | The overlay's shield, hint and mark outline, and the template's pointing bar: each is drawn by its own interface |
| The mark (box in page pixels, window size, selector) | `capture`'s `markFor`, `boxAround`, `areaAround`, `elementAt` | - |
| Screenshot | `capture`'s `screenshot` | Hiding typed text is on for live apps (`hideText`) and off in dev |
| Page and device | `capture`'s `pageNow`, `deviceNow` (new here; each flow built them itself before) | - |
| The page's errors | `capture`'s `keepErrors`, `recentErrors` | - |
| Checks where input enters | `capture/shared.ts` (`parseMark`, `parseScreenshot`, `parseDevice`, `parsePageError`, `limits`) | - |
| Note and report shape | `notes/shared.ts` (statuses, mark, replies with author and visibility) | - |
| What is taken | - | Marked HTML, code location, snippet and React components only in dev, never from a live app (0024) |
| Where it's saved | - | Notes go to the project's `reviewist/` folder; reports go to the developer's store (0024) |
