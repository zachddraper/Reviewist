# 0028: The Live tab: reading a live app's reports from dev
- **Status:** superseded by [0038](0038-remove-the-live-window.md)
- **Date:** 2026-12-15
- **Decided by:** built to the v1.1 plan ([0024](0024-v1-1-feedback-and-agents.md)), which the owner approved; the details below were chosen in build step 5 and are for the owner's review

Adds to [0024](0024-v1-1-feedback-and-agents.md) and [0027](0027-chat-in-the-note.md); nothing is superseded.

## Decision
| Topic | Choice | Turned down, and why |
|---|---|---|
| The reviewer key | `reviewist live key` prints `rvk_` and 32 random bytes. The developer puts it in a server-only variable and passes it to `feedbackHandler({ reviewerKey })`; a request with `Authorization: Bearer rvk_…` is a reviewer without `identify`. Compared by SHA-256 digest; a wrong `rvk_` key is a 401. A list of keys lets one be changed without a gap | Leaving it to the developer's `identify`: every app would write the same key check, and it would live outside the package (the owner: keep things central) |
| Where the key is kept | `<Reviewist home>/live-keys/<APP>.key`, readable by the user only. `live set` asks for it hidden; `live forget` and `disconnect` delete it | The settings table: `reviewist settings` lists it |
| `feedback.source` | Per app: the route's address (https; http only on this PC) or `github:owner/repo`. For GitHub, Reviewist takes the key of the person signed in to `gh` in memory and runs the package's own route over `githubIssuesStore` in its process | Its own GitHub reader: a second copy of the issue format |
| Who wrote a reply | With the reviewer key only, a reply may say `by` and `author: agent`; an agent's reply must be internal. The key can't send reports | Every reviewer naming any author: anyone with reviewer rights could pose as an agent |
| The reply box | Starts on **Internal**; **Reply to <user>** is a choice each time | Public by default: an aside to an agent could reach the user |
| Agents on a report | A run names its report as `live:<id>`. Its agent uses `reviewist live show/reply/status`; `live reply` is always internal. Whether its last reply asks and whether it's done are kept on the run (migration 0006), since the report lives in the live app | Mirroring the report into a dev note: two places to keep in step |
| Resuming | An internal reply (or **OK, go ahead**) resumes a waiting report session; a public reply to the user doesn't | Any reply: a note to the user isn't an answer to the agent |
| Reading | The list is read at most every 10 seconds per app (Refresh and any change read it again); a live app that doesn't answer in 20 seconds shows an error in the tab | Reading on every panel refresh (every 4 s) |

## Consequences
- The developer's live server must reach no further than its own store: Reviewist calls it, never the other way.
- Trying the GitHub source needs a real `gh` sign-in; tests use a stand-in.
