# Module Catalog

The source of truth for what each module owns. Update it with every module change. Each
function lives in exactly one module.

A module's public API is its `index.ts`. Code that runs in the page has its own entry,
`client.ts`, which uses neither Node nor anything on the PC.

| Module | Owns | Public API | Status |
|---|---|---|---|
| `core/gateway` | Passing traffic to the dev server, adding the overlay, its own page when the dev server is down, access limits | `startGateway`, `overlayTag`, `reservedPrefix`, `requestHeader`, `sameSite` | Built (steps 2, 3). Hands its own routes to a module, and only takes changes from a page on its own address. Reads the dev server's files for source maps (`fetchDev`). Asks for the overlay script on every page load, so a rebuilt overlay shows after a refresh (step 3b). `onPageLoad` and `status` options: starts the dev update check on each page load and reports it in `/__reviewist/status` (step 3c) |
| `core/db` | Opening the database and running `db/migrations` | `openDatabase`, `migrate` | Built (step 2) |
| `core/dev-server` | Starting and stopping the app's dev server on a free port | `freePort`, `runDevServer`, `stopDevServer`, `joinArgs` | Built (step 2) |
| `core/git` | Finding the main checkout from a worktree; the commit and whether it has uncommitted changes; whether a file changed since a commit | `mainCheckout`, `commitInfo`, `changedSince` | Built (steps 2, 3, 4) |
| `core/client/theme` | Browser only: the look of Reviewist's menus and popovers in the page, measured from the Next.js dev tools menu, light and dark | `menuTheme` | Built (step 4) |
| `core/client/popover` | Browser only: placing a panel like a popover on a button, growing out of it and shrinking back | `placePopover`, `grow`, `shrink`, `Anchor` | Built (step 4) |
| `core/http` | JSON in and out for Reviewist's own routes, with size limits | `HttpError`, `readJson`, `sendJson` | Built (step 4) |
| `core/dev-update` | Dev only: checking the Reviewist checkout's branch, pulling, installing and rebuilding, whether server-side parts changed, and switching branch (`npm run follow`) | `devUpdater`, `followBranch`, `serverStamp`, `isCheckout` | Built (step 3c). Fast-forward only; a lock file in the git folder keeps two `reviewist dev` processes from updating at once |
| `core/home` | Where Reviewist keeps its own data (`REVIEWIST_HOME`, else `~/.reviewist`) | `reviewistHome` | Built (step 2) |
| `app/cli` | The `reviewist` command: connect, dev, apps, inbox, note, settings | - | Built (step 2). Step 4: `inbox`, and `dev` starts the inbox when its port is free |
| `modules/setup` | Connecting a project, its abbreviation, framework detection and profiles; the app's port while it runs | `planConnect`, `connect`, `appFor`, `listApps`, `findAppByAbbreviation`, `recordPort`, `detectFramework`, `profiles`, `profileFor`, `suggestAbbreviation`; in the browser `client.ts`: `clientProfiles` (the Next.js badge and its menu) | Built (steps 2, 3). Claude Code checks come with `agents` |
| `modules/overlay` | Button, mark mode, shortcuts, right-click menu, note sheet, notes waiting on the device; receiving a note from the page; the "Update available, reload?" popup (step 3c); the R badge's states and its grey Notes pill (step 4) | `overlayScript`, `bundleReader`, `bundleVersion`, `versionOf`, `noteRoutes`, `notesPath`, `titleFrom`; browser code in `client/` | Built (step 3). Step 3b: reads the bundle again when `npm run build` replaces it, and keeps the last good one if it can't; the build swaps the file in whole. Step 3c: the popup, and reloading itself while handing over the mark and unsaved note |
| `modules/capture` | Screenshot, page, device, version and commit, code location, snippet, marked HTML | `capture`, `parsePageCapture`, `locate`, `findComponent`, `parseStack`, `elementFrame`; in the browser `client.ts`: `inspect`, `inspectArea`, `htmlOf`, `screenshot`, `selectorOf`, `describeDevice` | Built (step 3) |
| `modules/notes` | The `reviewist/` folder: files, note IDs, statuses, replies, archive | `createNote` (with files such as the screenshot), `listNotes`, `findNote`, `setStatus`, `addReply`, `closeNote`, `reopenNote`, `clearArchive`, `ensureNotesFolder`, `resolveRef`, `shownStatus` | Built (step 2). Step 3 added device, mark and marked HTML; see decision 0004. Step 4: `reopenNote` also sends a Ready to check or Won't do note back to New |
| `modules/inbox` | Listing, sorting, filtering and opening notes; Show me; "May be outdated" label; the full inbox on its own port and the access limits for notes on the app's address; what the button shows (session count, changed notes) | `startInbox`, `inboxData`, `appNoteRoutes`, `badgeData`, `lastNoteNumber`, `mayBeOutdated`, `markedFile`, `samePagePath`, `replyName`, `appApi`, `showPath`, `showKey`; in the browser `client.ts`: `notesUi` (the notes list, Show me and the badge's state in the overlay); the inbox page in `client/page/` (React) | Built (step 4). See decisions 0007 and 0008 |
| `modules/agents` | Configured agents, sending, Copy prompt, agent commands and guide | - | Planned |
| `modules/github-issues` | Issue preview and creation | - | Planned |
| `modules/nextjs-errors` | Offering to save a Next.js error as a bug | - | Planned |
| `modules/updates` | Support requests, update notice, Update and Skip | - | Planned |
| `modules/settings` | Every setting and its default | `definitions`, `getSetting`, `setSetting`, `resetSetting`, `listSettings`, `parseValue` | Built (step 2), with the settings the plan names so far. Step 3c added `dev.autoUpdate` (off). Step 4 added `inbox.port` (4747) |

