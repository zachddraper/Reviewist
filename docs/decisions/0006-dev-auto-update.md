# 0006: Keep the owner's Reviewist folder up to date by itself
- **Status:** accepted; how the owner hears and the reload are superseded by [0009](0009-dev-update-reloads-itself.md); "What's left by hand" by [0013](0013-updates-and-releases.md)
- **Date:** 2026-12-13
- **Decided by:** owner

Adds to [0005](0005-overlay-reload.md), which still stands except where noted below.

## Decision
| Topic | Choice | Why |
|---|---|---|
| What | When Reviewist runs from a git checkout, it can pull new commits on its branch and rebuild | The owner tries each step inside a linked app and shouldn't have to run `git pull` and a build by hand |
| When it checks | Each page load starts a check in the background; one at a time | Nothing runs while the app isn't used, and the page never waits for it |
| How the owner hears | The overlay shows "Update available, reload?" | The owner's wording |
| Clicking it | Reloads Reviewist only: the overlay swaps in the new bundle and keeps any unsaved note. The app's page isn't reloaded | The owner's choice; the app keeps its state |
| What's left by hand | Server-side changes need `reviewist dev` restarted; the popup says so instead of offering a reload | The overlay can swap itself, but the server parts run inside `reviewist dev`. The owner's goal is at most a dev server restart |
| Which branch | The branch the Reviewist folder is on. `npm run follow -- <branch>` switches it | The branch under review changes with each step, and each step's pull request names it |
| Safety | Fast-forward only. Uncommitted changes or a rewritten branch stop it with a message | Nothing on the PC is ever discarded |
| On or off | A setting, off by default | Only matters for working on Reviewist itself |
| Where it goes | Step 3c, next to step 3b | It builds on 3b's overlay reload |

## Turned down
- Checking every 30 seconds: runs when nobody is using the app.
- Pulling and rebuilding before the page loads: takes several seconds on every load.
- A GitHub webhook: GitHub can't reach the PC without a public address, which Reviewist never uses.

## Replaces
In 0005's "Not included", the line "Picking up a Reviewist merge to `dev` automatically". This
now happens for whichever branch the folder is on, `dev` included.

## Not included
- Restarting `reviewist dev`, or only its server parts, by itself.
- Picking the branch by itself, such as the newest pull request.
