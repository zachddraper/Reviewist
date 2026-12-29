# Reviewist v1.1 plan

> **Changed 2026-12-28:** the Live tab and Live window described here were removed before v1.1.0
> was released. See [decision 0038](../../decisions/0038-remove-the-live-window.md).

Drafted 2026-12-15 from the workflow the owner agreed case by case (below). Approved by the
owner on 2026-12-15. See [decision 0024](../../decisions/0024-v1-1-feedback-and-agents.md).

## Goal
Let a developer's app users report a bug or ask for a change from the live app, talk with the
developer about it, and let the developer fix it on dev with Claude, without leaving the app.

v1 stays as it is: Reviewist itself still runs only on dev, never on a public address. What
ships to the live app is a library inside the developer's own app.

## What v1.1 adds
1. **Feedback package.** A library the developer adds to their live app: capture, sending,
   each user's own inbox, and a review page for reviewers. Headless, with an optional,
   customizable template based on Reviewist's notes panel and buttons.
2. **Chat in the note.** Each note sent to Claude gets its own session, which talks with the
   developer inside the note.
3. **Live tab.** The dev notes panel also shows the live app's reports, and fixing them happens
   there.
4. **Agent on new issues.** `reviewist connect` offers a GitHub workflow with Claude's GitHub
   Action that starts on issues sent from dev.

## Workflow (agreed 2026-12-15)
| # | Case | Agreed |
|---|---|---|
| 1 | Setting up | One `reviewist connect` sets up dev review, then offers the feedback package for the live app and the GitHub agent workflow |
| 2 | Reviewing on dev | Unchanged: mark on any page, the note lands in `reviewist/` |
| 3 | Fixing a dev note | Send to Claude gives the note its own session. It posts what it found and its plan in the note and waits for the developer's OK before changing code. The developer replies in the note. Done means Ready to check |
| 4 | Going live | The developer adds the package and wires it to their own button and form, or uses the template. Reports go to their own database, GitHub issues, or both. Nothing from the dev overlay ships |
| 5 | An app user reports | Taps Report, picks Bug or Change, can point at part of the screen, writes a line, sends. The package adds screenshot, page, device and recent errors. It shows as New in their inbox |
| 6 | Triage | Reviewers the developer picks (checked on the server) see every user's reports on a review page in the live app. On dev, a Live tab in the notes panel reads the same reports |
| 7 | Fixing a live report | Only on dev: in the Live tab, Send to Claude works as in case 3, with the chat saved on the report and never shown to its user. The live app never starts changes; the package is only a channel between users and the developer. The GitHub agent workflow starts only on issues sent from dev |
| 8 | The user hears back | Each user's inbox shows only their own reports (checked on the server): status (New, Being looked at, Fixed, Won't do), the developer's replies, and their own replies. Alerts outside the app, such as email, are the developer's choice |

**Developer:** connects the project, reviews and fixes on dev as today with Claude chatting in
the note, adds the package to the live app, triages users' reports in the live review page or
the Live tab, replies and sets statuses, and fixes on dev.

**App user:** reports a bug or a change, sees their own reports and the developer's replies in
their inbox, and replies back. They never start changes.

## How it works

### Feedback package
Built from the same pieces as Reviewist's overlay (capture, the note shape), not a second copy.
Part of the `reviewist` package, as its own entry points, so one release carries both. The
developer installs it as a dependency of their app from the GitHub release, like Reviewist itself
([0013](../../decisions/0013-updates-and-releases.md)).

| Entry | Runs in | Gives |
|---|---|---|
| `reviewist/feedback` | The browser | `createFeedback(options)`: starts keeping the page's errors; `capture({ element? , box? })`; `send({ kind, text, capture })`; `mine()`; `reply(id, text)` |
| `reviewist/feedback/react` | The browser | The optional template: Report button, report sheet with point-at, the user's inbox, the review page. Each piece on its own, styled through theme settings, with the same switches as Reviewist's own |
| `reviewist/feedback/server` | The developer's server | `feedbackHandler({ store, identify })`: one route (a standard `Request` in, `Response` out) that checks every input and enforces who sees what; `githubIssuesStore(...)`; the `FeedbackStore` shape for the developer's own database |

- **A report** has: kind (bug or change), text, status, the user's id and name as the developer
  gives them, page, device, app version, time, screenshot with the mark, the marked item's
  selector, recent errors, and replies. Each reply says who wrote it and whether the user sees it
  (`public`) or only the developer and agents do (`internal`).
- **Stores.** The developer's own database through a small `FeedbackStore` they write (create,
  list, get, reply, set status), or GitHub issues through `githubIssuesStore({ token, repo })`, or
  both. A GitHub key stays on the developer's server, never in the browser. GitHub issues get the
  label `feedback`, never the label that starts the agent. Issues follow the `save-bug` skill's
  layout (summary, steps, expected and actual, page, item marked, screen size, screenshot). GitHub
  can't take an image through its API, so the screenshot goes in by a link the developer's store
  gives (`screenshotUrl`), or the issue says where it's kept.
- **Who sees what.** `identify(request)` is the developer's code and returns the user's id and
  whether they are a reviewer. A user gets only their own reports and only `public` replies. A
  reviewer gets every report. Enforced in the handler, not by hiding buttons.
- **Live-app safety.** Text field values are hidden in screenshots and password fields are always
  left out. Marked HTML, code location and snippet are not captured (no source maps on live).
  Every input is checked for size and shape where it enters, with the same rules as notes, and
  report text is shown as text, never as markup.
- **One mount point.** The template mounts in one provider component, outside page code, so the
  app works the same with or without it. An `enabled` option lets the developer switch it on per
  environment.
- **Light on the machine.** The package opens no database connections and runs no process of its
  own; every read and write goes through the developer's store functions.
- **Statuses for users.** New, Being looked at, Fixed, Won't do. They map to Reviewist's
  statuses: New; In progress; Ready to check and Closed show as Fixed; Won't do.

### Chat in the note
- One Claude Code session per note, as now ([0021](../../decisions/0021-select-mode-and-one-session-per-note.md)).
- The session writes what it found and its plan as replies in the note, then stops and waits.
  The note shows "Needs you" and so does the badge.
- A reply in the note goes back to that note's session (`claude --resume`). An OK on the plan lets
  it change code. When it's done it replies with a summary and sets Ready to check.
- The chat shows the session's progress as it works.

### Live tab
- Live reports are in the live app's store, apart from dev's, so Reviewist reads them through the
  live app's feedback route with a reviewer key made in the live app and kept in Reviewist's home
  on the PC (never in the project). It opens no database connection itself. The per-app setting
  `feedback.source` holds the route, or the GitHub repository when reports go to issues.
- The tab lists reports like notes, with the same search, statuses and Select mode. Reply and
  status changes go back to the store. Send to Claude starts a session in a worktree of the
  project; its chat is saved on the report as `internal` replies.

### Agent on new issues
- `reviewist connect` offers to add `.github/workflows/reviewist-agent.yml` using
  `anthropics/claude-code-action@v1`, triggered by `issues: labeled` with the label `reviewist`.
  Issues Reviewist creates from dev get that label; package reports never do.
- It's the developer's choice: connect asks, and off is the default. If they say yes, connect asks
  for their Claude key there (`ANTHROPIC_API_KEY`, or a `CLAUDE_CODE_OAUTH_TOKEN` from
  `claude setup-token`), typed in hidden, and saves it as the repository secret with GitHub's
  command-line tool. Reviewist never writes the key to a file, its database or a log. Without
  GitHub's command-line tool, connect says how to add the secret by hand. It also links the
  Claude GitHub app's install page, which the developer approves themselves
  ([decision 0026](../../decisions/0026-agent-workflow-key-at-setup.md)).
- The action only runs for people with write access, opens a branch and never merges. Its prompt
  asks it to post its plan as a comment and wait for the developer's OK, as in the note chat.

## Updates never need cleaning up
The owner's rule (2026-12-15, [decision 0025](../../decisions/0025-updates-need-no-cleanup.md)):
updating Reviewist, the package or the template never leaves anything for the developer to tidy.
- **Two kinds of thing in an app.** Everything Reviewist puts in a project or app is either
  Reviewist's (replaced whole on update, never edited by the developer) or the developer's (never
  touched by an update). Nothing is half of each.
- **The template is a package, not copied code.** The developer configures it (options, theme,
  slots) and mounts it in one place; its code stays in `reviewist/feedback/react`. As much as
  possible lives centrally in the package, so updating is a version bump and removing it is
  deleting the one mount and the dependency.
- **The developer's part is small and stable.** Their store functions, `identify`, the mount
  and its options. These are a public API: changing them needs a major version, with the old
  shape still accepted until then.
- **Saved data upgrades itself.** Notes and reports carry a format version, and Reviewist reads
  every older version and upgrades it when it next writes. Nothing asks for a migration by hand.
- **Files Reviewist writes** (such as the GitHub workflow, the notes folder's README) carry a
  "managed by Reviewist" mark and are replaced on update. If the developer edited one, it is left
  alone and Reviewist says so, never overwrites it.
- **Each step tests it.** A step that changes what Reviewist puts in an app also tests updating
  from the previous release and checks nothing is left behind.

## Modules
| Module | Change |
|---|---|
| `capture` | The click and tap capture (what was pointed at, where, on what screen size) is its own piece, shared by the overlay and the package, so a later tap-tracking feature can reuse it. Gains the page's error keeping (moved from `nextjs-errors`, which then uses it) and hiding text field values in screenshots, as switches. Used by the overlay and the feedback package |
| `notes` | Replies gain `public` / `internal` and an author kind (developer, user, agent); a "Needs you" state. The note shape is shared with reports |
| `feedback` (new) | The browser part, the server part and the stores; no UI |
| `feedback-template` (new) | The optional React template; uses `inbox`'s list rules, not a second list |
| `inbox` | Live tab (a second notes source), the chat view in a note, "Needs you" |
| `agents` | Session per note talks through replies, waits for OK, resumes on reply; works on a report too |
| `setup` | Offers the package and the agent workflow on connect |
| `settings` | `feedback.source` (per app), `agents.waitForPlanOk` (on) |
| `github-issues` | Adds the `reviewist` label to issues from dev |

## Build order
See [build-steps.md](build-steps.md). One thread, branch and pull request per step, merged into
`dev`. Pauses (⏸) for the owner after the template and after the Live tab.

## Questions settled with the owner
1. How the Live tab reads reports. **Answered 2026-12-15:** through the live app's feedback route
   with a reviewer key kept on the PC; no database connection of Reviewist's own.
2. The template is React only for v1.1; other frameworks use the headless parts. **Answered
   2026-12-15: yes.**
3. Point-at in the template reuses the overlay's mark mode (tap, or drag a box), moved into
   `capture` so both use one piece. **Answered 2026-12-15: yes.**

## Not in this repo
Moving an existing app's own feedback tool over to the package (its saved feedback, removing the
old code) is done in that app's repository, in its own thread.

## After v1.1
Tap tracking (reusing the capture piece), email or push alerts from Reviewist, a template for frameworks other than React, a shared
reviewer list across apps.
