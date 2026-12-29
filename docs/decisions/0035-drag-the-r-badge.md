# 0035: Dragging the R badge moves the Next.js badge too
- **Status:** accepted
- **Date:** 2026-12-19
- **Decided by:** the owner (2026-12-19) asked that dragging Reviewist's badge drags both, with the
  Next.js badge following the way ours follows when Next's is dragged, and the same snap into place;
  the details below were chosen while building it and are for the owner's review

Adds to [0008](0008-badge.md): the badge still stays put on its own (marking never moves it); only a drag moves it.

## Decision
| Topic | Choice | Turned down, and why |
|---|---|---|
| Who leads | The R badge follows the pointer; the framework's badge trails it like a train car, along its path, at the docked distance behind (the same follow as dragging Next's badge, roles swapped) | Both moving as one block: the owner asked for the follow |
| Letting go | The framework's badge snaps to the nearest corner by its own rules and bounce, and the R badge heads for its place beside it, as after dragging Next's badge | Our own corner rules: two sets of rules could disagree |
| How | The framework profile starts and moves its badge's own drag (`dragBadge`); for Next.js a press sent inside its shadow root, then trailing moves. The real pointer moves go to the R badge only while dragging | Setting the badge's position ourselves: it would fight Next.js's own position and corner memory |
| Tap or drag | A move of 5 px or more is a drag (Next.js uses the same); a drag never toggles marking, and marking stays as it was | - |
| Phones | The R badge takes the touch (no page scroll when a swipe starts on it), like Next.js's badge | - |
| No framework badge | The R badge doesn't move | Dragging it alone: it would leave its place beside nothing |
