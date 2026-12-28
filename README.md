# Reviewist

Mark a problem in any web app you're building, on phone or desktop, and hand it to an
agent or a developer to fix. Runs on dev and review builds only. It connects a project, runs its
dev server behind Reviewist, saves notes marked on the page or written by command, has a notes
panel in the app for taking each note from New to Closed, and sends notes to Claude Code or another
agent. The latest version is on [Releases](https://github.com/zachddraper/Reviewist/releases);
how it was planned is in [the v1 plan](docs/plans/v1/plan.md).

## Layout
- `src/app/`: entry points (command line, server, overlay), kept thin
- `src/modules/`: one folder per feature, listed in [the Module Catalog](docs/module-catalog.md)
- `src/core/`: shared platform code, including the gateway in front of the dev server
- `src/ui/`: shared components and styles
- `db/migrations/`: settings and note index database
- `examples/`: small sample apps used for testing
- `docs/decisions/`: what was decided and why
- `docs/releases/`: each release's notes

## Running it
Needs Node 22.18 or later, and git if the project uses it. Install a release from GitHub (each
release on the [Releases](https://github.com/zachddraper/Reviewist/releases) page links its
package; this is v1.1.0):

    npm install --global https://github.com/zachddraper/Reviewist/releases/download/v1.1.0/reviewist-1.1.0.tgz
    reviewist --version

Or, to work on Reviewist itself, from this repo: `npm install`, `npm run build`, `npm link`.

Then, in the project you're building:

    reviewist setup            # once: wraps the "dev" script, makes the reviewist/ folder, sets up Live
    npm run dev                # the app's usual address now goes through Reviewist

The reviewist/ folder gets a README.md that tells agents and people how the notes work (the
same guide as `reviewist guide`). Reviewist keeps it current; delete its first line to keep
your own edits instead. An agent can set up everything from that guide, the feedback package and
Live included.

`reviewist connect`, the older name, runs `reviewist setup`. In a terminal, setup's last part is
Live (see "The Live tab" below), when the app uses the feedback package.

To stop using Reviewist in a project, run `reviewist disconnect` there. It puts the "dev" script
back and forgets the app; it asks before deleting the reviewist/ folder, and keeps it unless you
type the number of notes. `npm uninstall --global reviewist` then removes Reviewist itself.

Every page of the app now has Reviewist's button:

| | Phone | Desktop |
|---|---|---|
| Mark one item | Button, then tap | Button, then click (the item under the mouse is outlined first) |
| Box an area | Button, then hold and drag | Button, then click and drag |
| Without the button | Long-press (not on links, images or text fields) | Right-click, then Feedback. Shift + right-click opens the browser's menu |

Write the note, pick tags and Save. The note goes into the project's `reviewist/` folder with a
screenshot, the page, the device, the app's version and commit, and, for React and Next.js, the
component, file and line with the source around it. If the PC can't be reached, the note waits on
the device and is sent later. Phones reach the app on the PC's own address, such as its Tailscale
address with the app's port.

If the app's usual port (such as 3000) is already taken, Reviewist uses the next free one
(3001, 3002 and so on) and prints the address. A port you choose with `--port` or `PORT` is never changed.

### Notes panel
The notes panel inside the app is the inbox. Reviewist's button is the R badge. Drag it to move it and the Next.js badge together to another corner. A small circle at its top right counts the notes made since
the dev server started, and turns blue when a note changes, such as an agent marking it Ready to
check. While marking it turns amber with a check (press the check to stop), and a grey **Notes**
pill comes out from under it, away from the screen's edge. Its menus and
popups look like the Next.js dev tools menu, light or dark as the device is.

Inside the app, on any device: tap the badge, then **Notes** (or double-click the badge). This lists the app's open notes,
with search (also by note ID, `FB-42`), status chips, and **Select** to choose several and send them to an agent. In select mode a click
selects a note, Ctrl or Cmd+click adds one, Shift+click a range, Ctrl or Cmd+A all, and a drag in the
list draws a box. **Select all** turns into **Deselect all** in the same spot once all are selected; **Cancel** or Esc leaves. On a phone, a tap adds or removes a note.
A note has its status, Reply, Show me, Close note, Reopen for a note that is Ready to check or
Won't do, Send to an agent, Copy prompt and Create GitHub issue. "May be outdated" marks a note
whose file changed since its commit. Closed notes are under **Archived**, where they can be
reopened, and the app's agent sessions under **Sessions**. Show me opens the note's page with its
mark on it, beside the original screenshot. With a note open, Space or a press on the badge adds
a new mark to that note. In every reply box (a note, a live report, and the feedback template's
reports), in the new-note box and in the template's Report box, Enter sends or saves and
Shift+Enter is a new line; on a phone the keyboard's return key does the same. A click on the app outside the panel closes it, unless a reply or an
issue form is unsent. Clear an app's archive with `reviewist archive clear`.

The panel has two windows that work the same way, **Dev** and **Live**, with a tab each in its
header. Click one, or press **Tab** to switch (Tab works as usual while you're typing in a box).
The panel opens on the window you used last. Dev holds the notes you mark on dev, in `reviewist/`.
Live holds the live app's reports and the notes you mark while Live is open, both kept in the live
app's own store (see "The Live tab" below). While Live is open the panel has a red edge and a red
**LIVE** label, and the R badge has a red ring, red while marking, so you know where a new mark is
saved. Live has the same Open, Archived and Sessions tabs: Archive sets a record Fixed for its user
and Reopen sets it New. Until Live is set up it says so, with `reviewist live set`.

### Agents
Set up an agent on the PC first, with `reviewist agents add`: Claude Code, or a custom command
that gets the prompt on its standard input. Claude Code needs its command-line tool signed in
(`claude auth login`) and the project trusted (run `claude` in it once); `reviewist agents check`
checks both. Then in the notes panel, open a note (or select several) and press **Send to Claude**. Each note gets its own background
session in a worktree of its own. It never merges.

**How agents work.** An agent reproduces the problem before changing code, names its root cause,
adds a test where it can, checks the fix in the running app and fixes only that note (anything
else it notices becomes a new note). When a note is unclear it asks. Its plan and its reply say
**Reproduced**, **Cause**, **Plan** or **Changed**, **Check** and **Risks**. When it can take screenshots, its
reply shows one from before the fix and one from after (`note reply --screenshot`, up to four
PNG or JPEG pictures, captioned by their file names).

**Chat in the note.** A Claude Code session first reproduces and looks into the note and posts what it found
and its plan in the note, then waits: the note and the badge show **Needs you** (amber). Answer
in the note: **OK, go ahead** (or any reply) resumes that same session with your answer. Once it
has made the change it replies with what it did and how to check it, and marks the note Ready to
check. While it works, the chat ends with its live progress. A reply you send while it's still working waits and
goes to the same session as soon as its turn ends. To let sessions fix straight away
without asking first, run `reviewist settings set agents.waitForPlanOk false` (custom agents
always do). The note and the **Sessions** tab show its state and last activity;
**Open in Claude** opens a Claude Code session on the PC without stopping it (`claude attach` while
it runs, the Claude desktop app once it has ended), and
**Copy prompt** covers a session you already have open. The `agents.permissionMode` setting says
what a session may do without asking (default `auto`). At most `agents.maxRunning` sessions work
at once (default 5); the rest wait as Queued and start as others finish. Change it with
`reviewist settings set agents.maxRunning 10`, or `0` for no limit.

    reviewist agents add Claude --type claude-code
    reviewist send FB-42 FB-43
    reviewist runs
    reviewist guide            # the short guide for agents

Notes by command (agents use the same commands):

    reviewist note add --title "Total is cut off" --tag Bug --page /account --text "..."
    reviewist note list
    reviewist note show FB-42
    reviewist note reply FB-42 --by Claude --text "Fixed in OrderCard"
    reviewist note reply FB-42 --by Claude --ask --text "Plan: ... OK to go ahead?"   # waits: Needs you
    reviewist note reply FB-42 --by Claude --text - --screenshot before.png --screenshot after.png
    reviewist note status FB-42 "Ready to check"
    reviewist settings

**Agent on GitHub issues (optional).** When you run `reviewist setup` in a terminal on a
project whose git remote is on GitHub, it asks whether to start a Claude agent on GitHub when you
send a note to an issue. No is the default. On yes it asks for your Claude key (an Anthropic API
key, or a token from `claude setup-token`) without showing it, saves it straight to the
repository's secrets with GitHub's command-line tool (`ANTHROPIC_API_KEY` or
`CLAUDE_CODE_OAUTH_TOKEN`), and writes `.github/workflows/reviewist-agent.yml`, which runs
Claude's GitHub Action. Reviewist never keeps the key. Without the command-line tool it says how
to add the secret by hand. Then commit and push the workflow to the default branch, and install
the [Claude GitHub app](https://github.com/apps/claude) on the repository.

Issues created from the notes panel carry the `reviewist` label, which starts the workflow;
reports from the feedback package never do. Claude posts what it found and its plan in the
issue and waits: reply `@claude OK` to let it go ahead on a branch with a pull request. It only
runs for people with write access and never merges. Reviewist keeps the workflow current when it
updates; once you edit the file, it's yours and Reviewist leaves it alone. To set it up later,
run `reviewist setup` again.

### Updates
Once a day Reviewist looks for a new release. The notes panel and the terminal then say so, with
a link to what changed. `reviewist update --install` installs it, and goes back to the version
you had if that fails; `reviewist update --skip` hides that version. After an update Reviewist
restarts its own server by itself, on the app's next page load, while your app's dev server keeps
running. The `updates.check` setting turns the daily check off.

Updating never leaves anything to clean up ([decision 0025](docs/decisions/0025-updates-need-no-cleanup.md)).
Every file in your project is either Reviewist's or yours. Reviewist's files (reviewist/README.md
and the agent workflow) carry a "Made by Reviewist" mark and are replaced on update; once you edit
one, it's yours and Reviewist leaves it alone. Reviewist's database moves on by itself, notes and
reports written by an older version still read, and they move to the new format the next time
they change. The feedback package is a dependency of your app: updating it is `npm install` with
the new release's package, and nothing of it is copied into your code. Each release is tested by
updating a project connected with the release before it and checking nothing is left behind.

If your app's framework isn't supported yet, `reviewist setup` (or `reviewist support`) gives
a link to ask for it on GitHub: an existing request, or a new one filled in with the framework,
its version and what notes miss. Nothing is posted until you submit it.

### Commands
| Command | What it does |
|---|---|
| `reviewist setup` | Set up the project in this folder (once): Reviewist's dev script, the reviewist/ folder, the optional GitHub agent workflow and Live |
| `reviewist connect` | The older name of `reviewist setup`, which it runs |
| `reviewist dev -- <command>` | Run the dev server behind Reviewist; `reviewist setup` makes `npm run dev` do this |
| `reviewist apps` | List connected apps |
| `reviewist disconnect` | Undo setup: the "dev" script goes back to the app's own command and Reviewist forgets the app. Asks before deleting the reviewist/ folder (type the note count); otherwise the notes stay |
| `reviewist note add`, `reviewist note list`, `reviewist note show`, `reviewist note reply`, `reviewist note status` | Notes by command, for people and agents |
| `reviewist archive clear` | Delete an app's closed notes for good, after typing their count |
| `reviewist agents add`, `reviewist agents remove`, `reviewist agents default`, `reviewist agents check` | Set up the agents Send uses |
| `reviewist send`, `reviewist runs`, `reviewist prompt` | Send notes to an agent, follow its sessions, or get the prompt for a session already open |
| `reviewist guide` | The guide for agents: setup, working on notes and reports, and adding the feedback package and Live to an app |
| `reviewist live key`, `reviewist live set`, `reviewist live forget` | Make a reviewer key (kept for the app of this folder), change where the Live window reads the live app's reports, or forget it |
| `reviewist live list`, `reviewist live show`, `reviewist live reply`, `reviewist live status` | Live reports by command; agents use these on a report sent to them (their replies are internal) |
| `reviewist update`, `reviewist update --install`, `reviewist update --skip` | Check for, install or skip a release |
| `reviewist support` | Ask for a framework to be supported |
| `reviewist settings`, `reviewist settings get`, `reviewist settings set`, `reviewist settings reset` | See and change settings |
| `reviewist --version` | The version installed |

`reviewist help` lists every option. Reviewist keeps its database in `~/.reviewist`; set
`REVIEWIST_HOME` to use another folder.

### Feedback from live apps
A library inside your own app lets its users report a bug or ask for a change from the live
app, and talk with you about it ([the v1.1 plan](docs/plans/v1.1/plan.md)). Reviewist itself
still runs only on dev. Use the ready-made React template, or call it from your own button and form.

Add it to the app like any dependency, from the same release (it's the `reviewist` package):

    npm install https://github.com/zachddraper/Reviewist/releases/download/v1.1.0/reviewist-1.1.0.tgz

**The template** (React 18 or newer) mounts in one place, around your app. It adds a Report
button, a report sheet (Bug or Change, point at part of the screen, screenshot), each user's
My reports with your replies, and a review page for your reviewers. Phone and desktop, light
and dark follow the device. Removing it is deleting the provider and the dependency:

```tsx
// app/layout.tsx (or your app's root)
import { FeedbackProvider } from "reviewist/feedback/react";

<FeedbackProvider
  endpoint="/api/feedback"
  enabled={process.env.NODE_ENV === "production"}   // off: only your app renders
  offset={{ bottom: 84 }}                            // room for your own tab bar
  avoid={["nav.tab-bar"]}                            // your fixed bars: the button sits above them
  pieces={{ inbox: true, pointAt: true, screenshot: true, button: true }}
  theme={{ mode: "auto", accent: "#2f6fdb", radius: 12 }}
>
  {children}
</FeedbackProvider>

// Your reviewers' page, on a route of your own (the server decides who sees reports):
import { FeedbackReview } from "reviewist/feedback/react";
export default function Page() { return <FeedbackReview />; }
```

While the sheet or popover is open it stays above everything else on the page, including
Reviewist's own badge on dev. `useFeedback().open()` opens the sheet from your own button (set `pieces.button` to false to
hide ours), and `<FeedbackInbox />` puts a user's reports on a page such as their account.
Every color is a theme setting (`theme.light`, `theme.dark`).

**Without the template**, your button and form call the browser part:

```ts
// In the browser
import { createFeedback } from "reviewist/feedback";
const feedback = createFeedback({ endpoint: "/api/feedback", appVersion: "1.4.0" });
const pointed = await feedback.pointAt();            // optional: tap an item or drag over an area
const capture = await feedback.capture(pointed);      // page, device, recent errors, screenshot
await feedback.send({ kind: "bug", text: "Paying does nothing", capture });
const mine = await feedback.mine();                   // this user's reports and public replies

// On your server, one route for GET and POST
import { feedbackHandler, githubIssuesStore } from "reviewist/feedback/server";
export const handler = feedbackHandler({
  store: githubIssuesStore({ token: process.env.GITHUB_TOKEN!, repo: "you/your-app" }), // or your own store
  identify: async (request) => ({ id: "user-id", name: "Ann", reviewer: false }),       // your sign-in
});
```

Screenshots hide what was typed in fields (`hideText: false` shows it) and never show
passwords. Each user only ever sees their own reports; reviewers see all of them.

**The Live tab.** The notes panel on dev also shows the live app's reports, in its **Live** window
with the same search, status chips and Select as Dev. To mark a note in Live, run a local copy of
the live version, switch to Live and mark: the note is sent to the live app as a **Developer**
note, which only reviewers see. Reviewist reads them through your live
app's feedback route with a reviewer key, and opens no database connection of its own.

`reviewist setup` sets it up in a terminal when the app depends on `reviewist` and its code imports
`reviewist/feedback/server`; otherwise it says how to add the package and skips Live. It asks for
the live app's feedback address (Enter skips), such as `https://your-app.example.com/api/feedback`,
or `github:you/your-app`. In your live app, pass the key to the route:

    feedbackHandler({ store, identify, reviewerKey: process.env.REVIEWIST_REVIEWER_KEY })

Setup finds the key by itself: `REVIEWIST_REVIEWER_KEY` in the app's `.env.local` or `.env`, or
the key `reviewist live key` made for this app. When there's none it asks you to paste one, and
shows what you typed, or makes a new one when you press Enter. For a live app elsewhere it prints
the `REVIEWIST_REVIEWER_KEY=…` line to put in the host's server-only settings. When the address is
the app itself on this PC (`http://localhost:…`, as with the Next.js example), it writes that line
to the app's `.env.local` instead, as UTF-8 (a file Windows PowerShell wrote as UTF-16 is rewritten).

`reviewist live set <address>` changes the address later and finds the key the same way
(`--key` gives it, for scripts). The key is kept in Reviewist's home on the PC (`live-keys/`);
`reviewist live forget` and `reviewist disconnect` remove it. GitHub issues are read as the person
signed in to GitHub's command-line tool (`gh auth login`), with no key of its own. The setting is
`feedback.source`.

In a report, the reply box starts on **Internal** (you and agents only); **Reply to <user>**
sends a public reply to their inbox. Status changes show to the user as New, Being looked at,
Fixed or Won't do. **Send to Claude** works as on a note: its findings, plan and summary are
internal replies on the report, which its user never sees, and **OK, go ahead** resumes it.

## Developing
    npm run check              # type-check, lint and tests
    npm run test:e2e           # builds, then runs the full flows in e2e/ in Chromium

The full flows need Playwright's Chromium once: `npx playwright install chromium`. Browser code is
in `client/` folders and `client.ts` files. `scripts/build-overlay.ts` builds the overlay, with the notes
panel, into one script; `scripts/build-package.ts` builds the feedback package's entries
(`reviewist/feedback`, `reviewist/feedback/server`, `reviewist/feedback/react`) and their types.

Trying Reviewist inside a linked app while working on it: turn on dev auto-update once with
`reviewist settings set dev.autoUpdate true` and restart `npm run dev`. Each page load then
checks the Reviewist folder's branch in the background, pulls and builds new commits, and the
overlay reloads itself, then shows a "Reviewist updated" pill for a few seconds. Changes to the
server-side parts restart Reviewist's own server by itself, with the app's dev server still
running; only a change to `src/app/dev.ts` or `src/core/dev-server.ts` shows a "Restart
reviewist dev" pill. `npm run follow -- <branch>` switches the folder to another branch. It only moves
forward: uncommitted changes or a rewritten branch stop it, and nothing is discarded.

## Contributing
Fork the repo and open a pull request against `dev`. [MIT license](LICENSE).

## Releasing (maintainers)
On `dev`, set the new version in `package.json` and add `docs/releases/vX.Y.Z.md`. Then open a pull
request from `dev` into `main`; once the full release check passes on Ubuntu and Windows and the
owner says go, merge it (a regular merge). The Release workflow then tags the merge, builds the
package and publishes the GitHub release, which running copies offer as an update. Nobody tags or
edits a release page by hand: to fix a release's notes, change its file, and the page follows
([decision 0019](docs/decisions/0019-releases-publish-themselves.md)).
