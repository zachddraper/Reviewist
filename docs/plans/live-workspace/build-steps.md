# Dev and Live workspaces: build steps

> **Changed 2026-12-28:** the Live tab and Live window described here were removed before v1.1.0
> was released. See [decision 0038](../../decisions/0038-remove-the-live-window.md).

One thread per step. Each step gets a branch from `dev` and a squash-merged PR into `dev`. Figma comes first for every UI step.

## 1. The key can send Developer notes (`feedback`)
Status: [x] done (PR #71)
- `feedbackHandler`: a send with the reviewer key is saved as a report with `from: "developer"`, shown only to reviewers, and allowed to carry marked HTML, code location and snippet.
- Bump the report's `schemaVersion`; `readReport` upgrades older reports.
- `githubIssuesStore`: never adds `reviewist` to a developer note; on a public repository it drops the code location, snippet and marked HTML.
- **Done when:** unit tests cover a key send, user and other-reviewer views, the public-repo guard and the label; old reports still read.

## 2. Live notes through Reviewist (`inbox` server)
Status: [x] done (PR #72)
- `live/new` sends a marked note to the live route with the key. Archive and Reopen map to Fixed and New.
- Split Sessions by `live:` refs. Add a `workspace` field to `BadgeData`.
- **Done when:** tests run against the in-memory store and the GitHub stand-in.

## 3. Figma
Status: [x] done (this PR; page "Dev and Live workspaces (v1.1)", badge set gains `Window`)
- On page "Dev and Live workspaces": window tabs in the header, the LIVE label, the red edge, the red badge, Live's Open/Archived/Sessions, and "Live isn't set up yet". Light and dark, PC and phone.
- **Done when:** frames are in the "Reviewist UI" file.

## 4. The two windows (`inbox` client, `overlay`)
Status: [x] done (this PR)
- Window tabs. Tab cycles between windows except while typing. The panel remembers the last window (`panel.lastWindow`).
- Live reuses Dev's list, note view and chat. Marking saves to the current window. The marker and the not-set-up line.
- **Done when:** e2e covers switching by click and by Tab, Tab while typing, marking in Live landing in the live store, the marker, and the not-set-up state. Screenshots match Figma on PC and phone.
- ⏸ Zach reviews on dev (skip this pause if he says so).

## 5. One `reviewist setup` command (decision 0037)
Status: [x] done (this PR)
- `reviewist setup` replaces `connect` (`connect` stays as an older name that runs it), and sets up Live as its last part. Asked only in a terminal.
- When the app depends on `reviewist` and imports `reviewist/feedback/server`, setup asks for the live address (Enter skips) or `github:owner/repo`, makes and saves the key, and prints the host line; when the address is the app itself on this PC, it writes `REVIEWIST_REVIEWER_KEY` to `.env.local` instead. Without the package it says how to add it and skips Live.
- The reviewer key is found by itself (`REVIEWIST_REVIEWER_KEY` in `.env.local` / `.env`, or the key `reviewist live key` made for the app); it's asked for only when none is found, and the typed key is shown. `reviewist live set` finds it the same way.
- Update the Next.js example's README.
- **Done when:** tests cover skip, a URL, GitHub, the app itself (`.env.local` written), and no package; the key found in `.env.local`, from `live key`, and asked for when neither has one; `connect` still works. The README lists every command.

## 6. Docs
Status: [x] done (this PR)
- README (windows, Tab, Live setup through connect).
- Module catalog rows for `feedback`, `inbox`, `overlay`, `app/cli` and `settings`.
- Decision 0036 (added with this plan): mark it built.
- `docs/releases/v1.1.0.md`. Parked items go to the post-v1 ideas list.
- **Done when:** type-check, lint and tests pass, and the change works in the running sample app.
