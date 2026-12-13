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
| Open notes | A small white circle with the count at the badge's top right, where the dot was, like an app icon's count; "99+" past 99. No pill at rest (the owner, 2026-12-13). It counts open notes made since the dev server last started, so restarting `npm run dev`, or the dev server with Enter, resets it. Reviewist takes the highest note number at that moment and counts open notes above it | Shows what this session added, not the whole backlog |
| Marking | The badge fills amber and the R becomes a check; it stays where it was. A grey pill reading "Notes" and the session's count (0 when there are none; right-aligned against the pill's padding, with room for 3 digits to its left) comes out from under it away from the nearest screen edge, and stays out while the notes list is open. Badge and pill together are always 118.25 × 36, the size of Next.js 16's badge with "1 Issue" (the owner, 2026-12-13); while it is out, the count circle on the badge moves into it. Pressing it opens the list; pressing the check stops marking | One button turns marking on and off; Notes replaces the separate Notes button |
| Needs you | When one of this app's open notes changes status or gets a reply after it was last seen, such as an agent setting Ready to check, the count circle turns blue; with no notes this session, a small white dot shows there instead. It clears when the notes list is opened. What was seen is kept per app in the browser; a note first seen is taken as it is, and changes made while the list is open don't count. Notes waiting on the device still show their red count instead | Says when something needs a look without opening the list |

The page reads this from `/__reviewist/api/inbox/badge` with each status check (every 4 seconds
while visible), under the same limits as the notes list: this app's open notes, Reviewist's header.

Menus, the note sheet, the notes list, notices and Show me use the Next.js dev tools menu's look, measured from Next.js 16: 12 px corners, a faint border and shadow, 6 px padding, 36 px rows with 6 px corners, 14 px Geist text, a grey footer. Light, or dark (#0a0a0a) when the device is, as Next.js's are. The hint and toast use the badge's dark glass. Shared as `menuTheme` in `core/client/theme`. The badge's count, Notes pill and this look were asked for and approved by the owner on 2026-12-13 (Figma pages "Overlay (as built)" and "PC inbox (as built)", kept matching the code), and the colon dropped from "Notes:".

Replaces the pencil and the cross from [0004](0004-step-3-overlay-and-capture.md).
