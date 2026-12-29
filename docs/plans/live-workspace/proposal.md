# Dev and Live workspaces: proposal

> **Changed 2026-12-28:** the Live tab and Live window described here were removed before v1.1.0
> was released. See [decision 0038](../../decisions/0038-remove-the-live-window.md).

Status: approved by the owner on 2026-12-19; ships in v1.1.0.

## Where things stand today
- Reports from the Report button (the feedback package) are saved in the live app's own store: its database, through the developer's `FeedbackStore`, or GitHub issues.
- v1.1 step 5 added a **Live** tab to the notes panel (decision 0028). It reads those reports through the live app's feedback route using a reviewer key (`rvk_…`). It only shows up after `reviewist live key`, adding the key to the host, and `reviewist live set`. Nobody had done that, so it looked like reports never reached Reviewist.
- The reviewer key can read and reply to reports, but can't send them.
- Notes you mark with the R badge are saved in the project's `reviewist/` folder and only ever cover the dev version.

## Principle
Each version of the app gets its own workspace. **Dev** and **Live** are two copies of the same window in the notes panel. Dev holds only notes marked in Dev. Live holds everything about the live version: reports from users, plus notes the developer marks while in Live. Both are kept in the live app's store.

## What changes
| # | Case | Decision |
|---|---|---|
| 1 | The panel's windows | Two windows, **Dev** and **Live**, that work the same way. Each has a tab button in the panel's header. |
| 2 | Switching | Click a tab, or press **Tab** to cycle Dev → Live → Dev. Tab works as normal while you're typing in a box. The panel opens on the window you used last. |
| 3 | What Dev holds | Only notes you mark in Dev, saved in `reviewist/` as they are today. |
| 4 | What Live holds | Reports from the live app's users, plus notes you mark in Live. Both are kept in the live app's store and read through its feedback route. |
| 5 | Marking a Live note | The R badge only ever runs on your local dev server, never on the live site. To work on live, you run a local copy of the live version, switch to Live and mark there. The note is sent through Reviewist to the live app's route with the reviewer key. |
| 6 | The reviewer key may send | A note sent with the key is saved as a report by **Developer**. Only reviewers see it; no app user does. It keeps the developer detail (marked HTML, code location, snippet). |
| 7 | Guard: no agent trigger | Developer notes never get the `reviewist` label, so the GitHub agent workflow doesn't start on them. |
| 8 | Guard: public stores | When the store is GitHub issues on a public repository, the code location, snippet and marked HTML are left out. |
| 9 | Live marker | While Live is open: a red **LIVE** label beside the window tabs, a thin red edge around the panel, and the R badge turns red. |
| 10 | Live's tabs | The same tabs as Dev. **Open** holds New and Being looked at. **Archived** holds Fixed and Won't do. Archive sets Fixed, and Reopen sets New. **Sessions** lists agent runs on live records. |
| 11 | Before Live is set up | The Live tab always shows. Until it's set up it says "Live isn't set up yet", with `reviewist live set`. |
| 12 | Setup in `connect` | When the app uses the feedback package, `connect` asks for the live app's feedback address (Enter skips) or `github:owner/repo`. It then makes the key, prints the one line to paste into the host's settings, and saves the key on the PC as it does today. GitHub needs no key. |
| 13 | Report button on the dev server | Not shown in Reviewist. Those reports stay in the dev server's own test store and are only for trying the button. |

## Supersedes
- Decision 0028's rule "the key can't send reports" (cases 6 to 8).
- The single Live tab beside Open (cases 1, 10 and 11).

## Parked
- A third workspace (for example staging).
- Mixing Dev and Live records in one list (Zach: keep them apart, since they're different versions).

## Module map (reuse before adding)
| Piece | Module | New or reused |
|---|---|---|
| Key may send, Developer reports, public-store guard | `modules/feedback` (`handler.ts`, `github-store.ts`, `shared.ts`) | Changed. The report gains `from: "developer"`, with a new `schemaVersion` upgraded by `readReport` |
| Sending a Live note through the key | `modules/inbox` (`live-api.ts`, `live-routes.ts`: `live/new`) | Changed |
| Window tabs, Tab cycling, LIVE marker, Live's Open/Archived/Sessions | `modules/inbox` (`client/panel.ts`, `client/live.ts`, `client/styles.ts`) | Changed. Live reuses the list, note view and chat built for Dev rather than its own copy |
| Badge turns red in Live | `modules/overlay` (via `BadgeData`) | Changed |
| Marking saves to the current window | `modules/overlay/client` (`outbox.ts`) | Changed |
| Setup in connect | `app/cli` (`connect`), using `inbox`'s `newReviewerKey` / `saveReviewerKey` and `parseSource` | Changed. Spotting the package is a plain dependency check, so nothing framework-specific |
| Settings | `settings`: `panel.lastWindow` (per app) | New setting |
