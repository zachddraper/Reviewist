# Module Catalog

The source of truth for what each module owns. Update it with every module change. Each
function lives in exactly one module.

| Module | Owns | Public API | Status |
|---|---|---|---|
| `core/gateway` | Passing traffic to the dev server, adding the overlay, its own page when the dev server is down, access limits | `startGateway`, `overlayTag`, `reservedPrefix` | Built (step 2). Access limits come with the notes API in step 3. Serving a rebuilt overlay without a restart comes in step 3b, and starting the dev update check on page loads in step 3c |
| `core/db` | Opening the database and running `db/migrations` | `openDatabase`, `migrate` | Built (step 2) |
| `core/dev-server` | Starting and stopping the app's dev server on a free port | `freePort`, `runDevServer`, `stopDevServer`, `joinArgs` | Built (step 2) |
| `core/git` | Finding the main checkout from a worktree | `mainCheckout` | Built (step 2) |
| `core/dev-update` | Dev only: checking the Reviewist checkout's branch, pulling, installing and rebuilding, and switching branch (`npm run follow`) | - | Planned (step 3c) |
| `core/home` | Where Reviewist keeps its own data (`REVIEWIST_HOME`, else `~/.reviewist`) | `reviewistHome` | Built (step 2) |
| `app/cli` | The `reviewist` command: connect, dev, apps, note, settings | - | Built (step 2) |
| `modules/setup` | Connecting a project, its abbreviation, framework detection and profiles | `planConnect`, `connect`, `appFor`, `listApps`, `findAppByAbbreviation`, `detectFramework`, `profiles`, `profileFor`, `suggestAbbreviation` | Built (step 2). Claude Code checks come with `agents` |
| `modules/overlay` | Button, mark mode, shortcuts, right-click menu, note sheet, the "Update available, reload?" popup (step 3c) | - | Planned |
| `modules/capture` | Screenshot, page, device, version and commit, code location, snippet | - | Planned |
| `modules/notes` | The `reviewist/` folder: files, note IDs, statuses, replies, archive | `createNote`, `listNotes`, `findNote`, `setStatus`, `addReply`, `closeNote`, `reopenNote`, `clearArchive`, `ensureNotesFolder`, `resolveRef`, `shownStatus` | Built (step 2) |
| `modules/inbox` | Listing, sorting, filtering and opening notes; Show me; "May be outdated" label | - | Planned |
| `modules/agents` | Configured agents, sending, Copy prompt, agent commands and guide | - | Planned |
| `modules/github-issues` | Issue preview and creation | - | Planned |
| `modules/nextjs-errors` | Offering to save a Next.js error as a bug | - | Planned |
| `modules/updates` | Support requests, update notice, Update and Skip | - | Planned |
| `modules/settings` | Every setting and its default | `definitions`, `getSetting`, `setSetting`, `resetSetting`, `listSettings`, `parseValue` | Built (step 2), with the settings the plan names so far. The dev update setting comes in step 3c |

