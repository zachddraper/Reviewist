# 0005: Serve a rebuilt overlay without a restart
- **Status:** accepted
- **Date:** 2026-12-13
- **Decided by:** owner

Adds to [0001](0001-foundations.md) and [0003](0003-step-1-changes.md), which still stand.

## Decision
| Topic | Choice | Why |
|---|---|---|
| Overlay bundle | The gateway notices when `npm run build` replaces the overlay bundle and serves the new one on the next page load | The owner tries Reviewist inside a linked app whose dev server is hard to restart |
| What still needs a restart | Changes to Reviewist's server-side parts, such as the gateway or how notes are saved | Those run inside `reviewist dev`, which starts the app's dev server |
| Where it goes | A small step 3b, after step 3 and before step 4 | It builds on the overlay from step 3 and saves restarts during the step 4 review and every review after |

## Not included
- Reloading the page by itself after a rebuild. A refresh is enough.
- Picking up a Reviewist merge to `dev` automatically. The linked folder still needs the new
  code and a rebuild.
