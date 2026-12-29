# 0013: Updates, releases, and Reviewist restarting itself (step 7)
- **Status:** accepted; the "Publishing" row is replaced by [0019](0019-releases-publish-themselves.md)
- **Date:** 2026-12-14
- **Decided by:** the owner chose how people install Reviewist and that `reviewist dev` restarts
  its own server after an update (2026-12-13); the rest by the step 7 build, for the owner to confirm

Adds to the plan's "Updates" section, which still stands, and answers its first "Open" item.
Changes [0006](0006-dev-auto-update.md) and [0009](0009-dev-update-reloads-itself.md) where
they say a server-side change needs `reviewist dev` restarted: now only a change to its small
outer part does.

## Decision
| Topic | Choice | Why |
|---|---|---|
| How people install | From GitHub releases: each release carries the built package, `reviewist-<version>.tgz`, installed with `npm install --global <its link>`. Not published on npm | The owner's choice: one place to publish, no npm account. Can move to npm later |
| Publishing | Pushing a tag `vX.Y.Z` on `main` runs `release.yml`: it checks the tag is on `main` and matches `package.json`, builds, packs and creates the GitHub release with the notes in `docs/releases/vX.Y.Z.md`. Only with the owner's OK, after the release check is green | Decision 0002: publishing the release is what makes the notice show |
| The check | Once a day, by the process that has the full inbox (also on its first start), GitHub's list of releases is read; the newest published one carrying its package is remembered in the database. A failed check counts, so an offline PC doesn't retry on every page load. Setting `updates.check` (on). Only for a Reviewist installed from a release: a git checkout keeps itself up to date with git and dev auto-update | The plan: once a day |
| The notice | In the full inbox on the PC only, between the header and the filters: "Reviewist X is out. You have Y.", What changed (the release's notes, as plain text, with a link to the release), Skip and Update. Then "Updating to X", then "Updated Reviewist to X." or why it failed, until closed. Also `reviewist update` (`--install`, `--skip`) | The plan's access table: updates are the PC's. Release notes come from outside, so they're never shown as markup |
| Update | Installs the new package with npm, then runs the installed `reviewist --version`. If either fails, it installs the version that was running again from its release and says so. One Update at a time on the PC (a lock file in Reviewist's home) | The plan: return to the old version if it fails. This also answers the plan's open question on rolling back |
| Skip | Hides that version only; a newer release is offered again | The plan |
| After an Update | Reviewist's own server restarts into the new version by itself. Other `reviewist dev` processes notice the installed version on their next page load and restart the same way. Apps connected with a framework that had no profile switch to the new one if it now has one, unless `setup.profile` was set by hand | The plan; the owner's choice not to restart by hand |
| Restarting itself | `reviewist dev` is split in two. Its outer part starts the app's dev server and keeps it running; Reviewist's own server (gateway, inbox, note routes) runs in a child process, which exits and is started again when its code changes on disk, after a dev auto-update or an installed release. The app's dev server never restarts; pages reconnect within a moment | The owner's choice (2026-12-13): no restarting `npm run dev` after an update |
| What still needs a restart by hand | A change to the outer part itself (`app/dev.ts`, `core/dev-server.ts`). The "Restart reviewist dev" pill then shows, as before | It can't replace itself without stopping the dev server it owns; it's kept small so this is rare |
| Request support | For a framework without a profile, `reviewist connect` and `reviewist support` look for an open or closed issue tagged "add support" naming it; if there's one, they give its link, else GitHub's new issue page filled in with the framework, its version and what notes miss. Nothing is posted; the person submits it | The plan |
| Version numbers | `MAJOR.MINOR.PATCH`, tags `vX.Y.Z`. `package.json` holds the version of the next release | Answers the plan's open question |

The design is the "Step 7" boards on the Figma page "PC inbox (as built)", light and dark.

## Not included
- Checking for releases from a git checkout.
- A support request from the inbox: it's on the command line, where connecting happens.
- Pre-releases: they're never offered.
