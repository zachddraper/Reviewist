# 0008: Reviewist's button as an R badge
- **Status:** accepted
- **Date:** 2026-12-13
- **Decided by:** the owner, during the step 4 review

Changes how the button looks and what it shows. The design is the "Reviewist badge" component in the project's Figma file, measured against the Next.js badge. Where it sits stays as in
[0007](0007-inbox.md)'s "Button and the badge's menu" row.

## Decision
| State | What the button shows | Why |
|---|---|---|
| At rest | A black circle the Next.js badge's size, with a white R, a thin amber ring and a soft shadow. Pressing it starts marking | Matches the framework's badge but is clearly Reviewist's |
| Open notes | Grows into a pill, "R Notes: 3", with the count right-aligned in a slot three digits wide so the pill keeps its width, like Next.js's "1 Issue". It counts open notes made since the dev server last started, so restarting `npm run dev`, or the dev server with Enter, resets it. Reviewist takes the highest note number at that moment and counts open notes above it. The pill grows away from the screen's edge | Shows what this session added, not the whole backlog |
| Marking | The whole badge fills amber and the R becomes a check. Pressing the check stops marking, as the cross did | One button turns marking on and off |
| Needs you | A small red dot at the top right when one of this app's open notes changes status or gets a reply after it was last seen, such as an agent setting Ready to check. It clears when the notes list is opened. What was seen is kept per app in the browser; a note first seen is taken as it is, and changes made while the list is open don't count. Notes waiting on the device still show their red count instead | Says when something needs a look without opening the list |

The page reads this from `/__reviewist/api/inbox/badge` with each status check (every 4 seconds
while visible), under the same limits as the notes list: this app's open notes, Reviewist's header.

Replaces the pencil and the cross from [0004](0004-step-3-overlay-and-capture.md).
