# Reviewist v1 plan

Approved by the owner on 2026-12-12. Updated the same day with what
[step 1](step-1-findings.md) found; see [decision 0003](../../decisions/0003-step-1-changes.md).
Updated 2026-12-13 with step 3b; see [decision 0005](../../decisions/0005-overlay-reload.md).
Updated 2026-12-13 with step 3c; see [decision 0006](../../decisions/0006-dev-auto-update.md).
Updated 2026-12-13 with Next.js error capture in step 6; see [decision 0011](../../decisions/0011-github-issues-and-nextjs-errors.md).
Updated 2026-12-14 with how people install Reviewist and how it updates; see [decision 0013](../../decisions/0013-updates-and-releases.md).

## Goal
Mark a problem in any web app you're building, on phone or desktop, and get it fixed
without losing track of it. Dev and review builds only, open source, no sign-in.

## How it works
`device -> Reviewist -> the app's dev server`

- One command connects a project. It changes the command that starts the dev server, not
  the app's pages.
- Reviewist sits in front of the dev server and adds its button to every page before the
  app's own code runs. If the app won't start or a page breaks, Reviewist still shows its
  own page, so the error can be saved as a note.
- Reviewist takes over the address the app already uses, so sign-in keeps working. The dev
  server moves to another port.
- For Next.js, Reviewist presents the dev server's own address on Next.js's dev requests.
  Without that, pages opened from a phone load but don't respond.
- Notes live in the project being reviewed. Each app's notes panel is its inbox; there is no
  separate inbox on the PC ([decision 0018](../../decisions/0018-notes-panel-is-the-only-inbox.md)).

## Modules
| Module | Owns |
|---|---|
| `setup` | Connecting a project, detecting its framework, saying what is supported |
| `overlay` | The button, mark mode, long-press and right-click menu, the note sheet |
| `capture` | Screenshot, page, device, version and commit, code location and snippet |
| `notes` | The `reviewist/` folder: reading, writing, statuses, replies, archive |
| `inbox` | Listing, filtering and opening notes; Show me |
| `agents` | Configured agents, Send to agent, Copy prompt, commands for agents and their guide |
| `github-issues` | Issue preview and creation |
| `nextjs-errors` | Offering to save a Next.js error as a bug |
| `updates` | Support requests, update notice, `reviewist update` (install and skip) |
| `settings` | Every setting and its default |
| `core/gateway` | Passing traffic to the dev server, adding the overlay, access limits |

## Behavior

### Framework profiles
Setup detects the framework and picks a profile, which can be changed in settings.

| Profile | Captures |
|---|---|
| Next.js | Everything, plus error detection |
| React | Component, file and line where available, source, HTML |
| Anything else | HTML, position in the page, commit if the project uses git |

Unsupported framework: say so, show what notes will include, and let the user start anyway.
"Request support" checks for an existing issue, then opens a filled-in issue tagged
"add support" on Reviewist's GitHub page. It contains only the framework, its version and
the missing captures. The user submits it, and only then needs a GitHub account.

### Marking
| | Phone | Desktop |
|---|---|---|
| Pick one item | Tap | Click |
| Box an area | Hold, then drag | Click and drag |
| Scroll while marking | Drag one finger | Mouse wheel |
| Without the button | Long-press | Right-click, then Feedback |

- Hold time starts at 0.4 seconds. Hold time and the long-press shortcut are settings.
- A tap or click outlines the smallest component the item belongs to, or the item itself when
  the app has no components Reviewist can see. It always shows something.
- A mark stays where it was made on the page and moves with it when scrolling. Its corners are
  rounded.
- Mark mode pauses the app, so taps don't press its buttons.
- Long-press doesn't apply to links, images and text fields; use the button there.
- Right-click opens Reviewist's menu (Feedback, Copy, Open link in new tab). Shift +
  right-click opens the browser's own menu.
- The button is the Next.js badge's size and stacks above it, or below it when the badge is at
  the top, and follows it without covering it. While the badge's menu is open, the button pivots
  around the badge to sit level with it, beside it, keeping the same gap to the badge. If the badge can't be found, the button
  uses its own corner.
- The button is an R badge styled like the Next.js badge, with a small count circle for open notes made since the dev
  server started (blue when a note changes), amber with a check while marking, when a grey "Notes" pill with the count comes out from
  under it
  ([0008](../../decisions/0008-badge.md)).
- If the page removes the button, it puts itself back. If the dev server stops while a page is
  open, the overlay says so.
- The note sheet has the note, tags (Bug, Idea, Confusing, Wording) and Save.
- A note that can't be sent is kept on the device and retried.

### Code snippet
Component, file and line; about 20 lines of source around it; the marked item's HTML,
trimmed and without password fields; the commit and whether there were uncommitted changes.
For a box, use the smallest component that contains it.

The location is looked up on the PC from the app's source maps. If the exact line can't be
found, which is common in Safari and other iPhone browsers, the note uses the line where the
component starts.

### Notes folder
    reviewist/
      .gitignore            ignores everything in this folder
      FB-000042/
        NOTE.md
        screenshot.jpg
      archived/
        FB-000031/

- Laid out like a skill. `NOTE.md` starts with name, description, status, tags, page,
  app version and commit; then the note, code location, snippet, screenshot and replies.
  A reply can carry a new mark added to the note later, with its own screenshot.
- **Note IDs** are also the folder names: the app's abbreviation, then a six-digit count,
  from `FB-000001` to `FB-999999`. The title is only in `NOTE.md`.
- Each project counts from 1. Numbers are never reused, even after the archive is cleared,
  so the last number used is remembered. Two notes saved at once never get the same number.
- Setup suggests the abbreviation from the app's name. It must be unique among connected
  apps, and is fixed once the first note exists.
- Search and commands also accept the short form: `FB-42`, or `42` within one app.
- This folder is the one source of truth. Hand edits show up in the inbox. A file that
  can't be read is flagged, never overwritten.
- It is always in the main checkout, even when reviewing from a worktree.
- Closing a note moves its whole folder to `archived/`; reopening moves it back.
- "Clear archive" deletes everything in `archived/` for good, after confirming the count.
- No backup copy is kept.

### Statuses
| Status | Meaning |
|---|---|
| New | Just saved |
| In progress | Being fixed |
| Ready to check | A fix is in |
| Closed | The owner checked it |
| Won't do | Decided against |

Reopening asks for a reply and returns the note to New. Agents can go as far as Ready to
check. If a file is edited to Closed by anyone else, the inbox shows Ready to check.
"Show me" opens the page with the mark on it, beside the original screenshot.

### Inbox
- The notes panel in the app is the inbox (decision 0018): search, filter by status, choose
  several notes to send, and see the app's agent sessions.
- "May be outdated" shows on a note when the marked file has changed since the commit the
  note was made on. It needs git and a known file, and never changes the status by itself.

### Access
| | In the app being reviewed (notes panel) | On the PC itself (commands) |
|---|---|---|
| Add notes | Yes | Yes |
| See open notes | This app only | All apps |
| See and reopen closed notes (Archived) | This app only | See only |
| Reply, Show me, Close, Reopen, status | This app only | Reply, status (not Close, Reopen, Won't do) |
| Send to agent, Copy prompt, its sessions, GitHub issue | This app only (decision 0017) | Send, prompt, sessions |
| See that a release is out | Yes | Yes |
| Set up agents, install updates, clear the archive, settings, setup | No | Yes (decision 0018) |

Tailscale passes phone requests on from the PC's own address, so the sender's address can't tell
the PC from a phone. That's why anything that sets up commands, installs or deletes for good is a
command on the PC, never a button in the app.

### Agents
- Agents are added on the PC with `reviewist agents add`: name, type and how to start them. The button uses the
  configured name ("Send to Claude"); with several, the default shows and an arrow lists
  the rest. With none, it says how to set one up. Each app can have its own default.
- v1 types: Claude Code, and Custom (a command that starts any other agent).
- Sending starts a new session on the PC in its own worktree for each chosen note (decision 0021).
  At most `agents.maxRunning` (default 5, 0 = no limit) work at once; the rest wait as Queued.
  It reads the note folder, fixes, replies and marks Ready to check. It never merges.
- For Claude Code, the session runs in the background and the notes panel shows its progress. Once it
  stops, "Open in Claude" moves it to the Claude desktop app.
- Setup checks that Claude Code's command-line tool is signed in (separate from the desktop
  app) and that Claude trusts the project folder, and says how to fix either.
- "Copy prompt" covers a session that is already open.
- Agents can install and connect Reviewist, and list, read, create, reply to and move
  notes, all by command. A short guide for agents ships with it.
- Agents get no command to close a note, create a GitHub issue without the owner's OK, or
  turn off a safeguard.

### GitHub issues
- Always started by hand, with an editable preview. Nothing posts until Create is pressed.
- Contains the note, page, device, version, commit, code location and snippet. The HTML is
  left out, because it can hold private data.
- Posts through the GitHub command-line tool on the PC. Without it, the filled-in GitHub
  page opens instead. Reviewist never stores a GitHub key.
- The issue names the screenshot file; "Copy screenshot" lets the user paste it in.
- The note links to its issue, and the button becomes "View issue".
- Tracking the `reviewist/` folder in git is a per-app setting, off by default.

### Next.js errors
A new error offers "Save as bug?" with the error, file and line filled in. Each error asks
once. Nothing is saved unless the user says yes.
While marking, pressing Next.js's "Issues" pill or anything in its error popup marks it, and the
note gets the error's message, stack, file and line and the page. Outside marking, Next.js
behaves as usual.

### Updates
Reviewist checks once a day for a published release; the notes panel and the terminal say so,
with a link to what changed. `reviewist update --install` installs it and returns to the old
version if that fails; `--skip` hides that version (decision 0018). Apps whose
framework became supported switch to the new profile.
Releases are published on GitHub with their built package, which `npm install --global`
installs. After an update, Reviewist's own server restarts by itself while the app's dev server
keeps running ([0013](../../decisions/0013-updates-and-releases.md)).

### Settings
Everything above is configurable. Safeguards start on, and only the owner can turn one off.

## Build order
Each step gets its own thread, branch and pull request.

1. **Test the risky parts.** Done 2026-12-12: the design works. See the
   [findings](step-1-findings.md). Still to check along the way:
   - a full Google sign-in, and use from the iPhone, when the first real app is connected
   - finding a component by name on the first real app, in step 3
   - moving a session that is waiting for an answer to the desktop app, in step 5
2. **Project setup, then `gateway`, `setup`, `notes` and `settings`.** Done when a sample
   app can be connected with one command and a note written by command appears in its folder.
   Done 2026-12-13: [PR #2](https://github.com/zachddraper/Reviewist/pull/2).
3. **`overlay` and `capture`.** Done when a note can be marked and saved on phone and
   desktop. Pause: the owner tries it. Done 2026-12-13: [PR #3](https://github.com/zachddraper/Reviewist/pull/3).
3b. **Overlay reload.** After Reviewist is rebuilt, the gateway notices the new overlay bundle
   and serves it on the next page load, with no restart of the app's dev server. A page refresh
   is enough. Changes to Reviewist's server-side parts, such as how notes are saved, still need
   `reviewist dev` restarted. Done when a rebuilt overlay shows after a refresh while the dev
   server keeps running. See [decision 0005](../../decisions/0005-overlay-reload.md).
   Done 2026-12-13: [PR #6](https://github.com/zachddraper/Reviewist/pull/6).
3c. **Dev auto-update.** For working on Reviewist only, when it runs from a git checkout on the
   owner's PC; off by default, and a setting turns it on. Each page load starts a quick check in
   the background, so the page doesn't wait, and only one check runs at a time. It fetches the
   branch the Reviewist folder is on. When there are new commits, it pulls them, runs
   `npm install` if the lockfile changed, then `npm run build`. Then the overlay reloads Reviewist
   only, by itself, unless a note is being written or the notes list is open: it removes itself
   and loads the new bundle, keeping the mark and any note not yet saved, while the app's page
   stays as it is, and a "Reviewist updated" pill shows for a few seconds (decision 0009).
   This covers overlay changes. If server-side files changed, that isn't enough: a
   "Restart reviewist dev" pill says so instead. Nothing runs while the app isn't being used. To follow another branch,
   `npm run follow -- <branch>` switches the folder to it and builds; each step's pull request
   names its branch. It only moves forward: if the folder has uncommitted changes, or the branch
   was rewritten, it stops and says so, and never discards anything. Done when a commit pushed to
   the followed branch shows in the linked app after clicking the popup, with no `git pull`, no
   build by hand, no page refresh and, for an overlay change, no restart. See
   [decision 0006](../../decisions/0006-dev-auto-update.md).
4. **`inbox`.** Done when a note can go from New to Closed, with the access limits tested.
   Pause: the owner tries it. Done 2026-12-13, approved by the owner; see
   [decision 0007](../../decisions/0007-inbox.md).
5. **`agents`.** Done when a note sent to Claude Code comes back Ready to check.
6. **`github-issues` and `nextjs-errors`,** including marking Next.js's Issues pill and error
   popup (the owner's choice, 2026-12-13). See [decision 0011](../../decisions/0011-github-issues-and-nextjs-errors.md).
   Done 2026-12-13: [PR #12](https://github.com/zachddraper/Reviewist/pull/12).
7. **`updates`,** then the first release, `v1.0.0`. Also `reviewist dev` restarting its own
   server after an update (the owner's choice, 2026-12-13). See
   [decision 0013](../../decisions/0013-updates-and-releases.md). The release itself, with the
   owner's OK: merge `dev` into `main` once the full release check is green, then tag `v1.0.0`,
   which publishes it.

Connecting the first real app is a small change in that app's own repo, in its own thread.

## Version control
module branch -> `dev` -> `main` (first release, tagged `v1.0.0`).
See [decision 0002](../../decisions/0002-version-control.md).

## Open
Nothing yet. The package and how it's installed, version numbers and rolling back are settled in
[0013](../../decisions/0013-updates-and-releases.md).

## After v1
Next: the [v1.1 plan](../v1.1/plan.md) (feedback from live apps, chat in the note, Live tab, agent on new issues). Later: browser extension, more ready-made agent types, more framework profiles.
