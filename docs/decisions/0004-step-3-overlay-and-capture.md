# 0004: Overlay and capture (step 3)
- **Status:** accepted (the owner approved merging step 3 as built)
- **Date:** 2026-12-13
- **Decided by:** owner

Adds to [0001](0001-foundations.md) and [0003](0003-step-1-changes.md), which still stand.

## Decision
| Topic | Choice | Why |
|---|---|---|
| Note file | Front matter adds `device` and `mark` (kind, position and size in page pixels, window size, selector). The marked HTML goes under `### Marked HTML` in the Snippet section. Whether there were uncommitted changes is a line in Code location; `commit` stays the bare hash | The plan names the device and the HTML as part of a note, and Show me (step 4) needs the mark's place. A bare hash keeps "May be outdated" simple |
| Title | The first line of the note, cut at about 80 characters | The plan's sheet has no title field |
| Button and the Next.js badge | The badge's size, stacked above it, or below it when the badge is at the top. While the badge's menu is open it steps sideways out of the menu's way, with the same gap (replaced by [0007](0007-inbox.md): it now pivots around the badge; its look is replaced by [0008](0008-badge.md)). Asked for by the owner after trying step 3 | Beside the badge, it sat where the menu opens |
| Overlay | Plain DOM in a shadow root, not React | It runs inside the reviewed app, often a React app of another version; a second React there risks clashes and slows every page |
| Browser code | Each module's browser code is in `client/` with a `client.ts` entry, bundled by esbuild into one script | Modules stay separate in the browser as on the PC |
| Screenshot | The page redrawn in the browser (`modern-screenshot`), the visible part only, with the mark drawn on | Browsers don't let a page take a real screenshot. Video, canvas and images from other sites may come out blank |
| Code location | Source maps read on the PC with `@jridgewell/trace-mapping`, through the dev server or from the project folder only. Fallback: the component's name looked up in the project's own source | Decision 0003 |
| A note sent twice | The page gives each note an ID; the gateway remembers the ones it saved until it stops | A retry after a lost answer shouldn't save a second note |
| Changes from a page | Only with Reviewist's header and from the gateway's own address | A page on another site can't add notes |
| Full-flow tests | Playwright with Chromium, on desktop and phone-sized touch screens | Marking can only be tested in a browser |

## Consequences
- The marking and screenshot code was written new: the owner's private app's code, which
  decision 0002 planned to start from, isn't in this repo.
- Safari itself isn't tested automatically; the owner tries it on the iPhone.
