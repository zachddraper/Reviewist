# 0006: Keep the owner's Reviewist folder up to date by itself
- **Status:** accepted
- **Date:** 2026-12-13
- **Decided by:** owner

Adds to [0005](0005-overlay-reload.md), which still stands except where noted below.

## Decision
| Topic | Choice | Why |
|---|---|---|
| Helper | A dev-only helper on the owner's PC follows one Reviewist branch, pulls new commits and rebuilds | The owner tries each step inside a linked app and shouldn't have to run `git pull` and a build by hand |
| How it hears of new commits | It fetches from GitHub about every 30 seconds | GitHub can't reach the PC without a public address, which Reviewist never uses |
| Which branch | The one named when it starts. Starting it again with another name switches to that branch | The branch under review changes with each step, and each step's pull request names it |
| Safety | Fast-forward only. Uncommitted changes or a rewritten branch stop it with a message | Nothing on the PC is ever discarded |
| What's left by hand | Overlay changes: a page refresh (step 3b). Server-side changes: restarting `reviewist dev`, which it points out | The owner's goal is at most a dev server restart |
| Where it goes | Step 3c, next to step 3b. Not part of the installed package | It is for working on Reviewist, not for people using it |

## Replaces
In 0005's "Not included", the line "Picking up a Reviewist merge to `dev` automatically". The
helper now does this for whichever branch it follows, `dev` included.

## Not included
- Restarting `reviewist dev` by itself.
- Picking the branch by itself, such as the newest pull request.
