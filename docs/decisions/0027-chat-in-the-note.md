# 0027: Chat in the note: how it's kept and resumed
- **Status:** accepted
- **Date:** 2026-12-15
- **Decided by:** built to the v1.1 plan ([0024](0024-v1-1-feedback-and-agents.md)), which the owner approved; the details below were chosen in build step 4 and are for the owner's review

Adds to [0021](0021-select-mode-and-one-session-per-note.md) (one session per note) and
[0020](0020-open-in-claude-by-session-id.md); nothing is superseded.

## Decision
| Topic | Choice | Turned down, and why |
|---|---|---|
| Who wrote a reply, and whether it asks | In the reply's heading: `### Claude (agent, asks) · <time>`. An older Reviewist still reads it, as a name | A separate file or the database: the note folder is the one source of truth |
| Format version | Such a reply makes the note `format: 2`, written as it's added; no `format` is 1. A note with a newer format is flagged as unreadable and never rewritten ([0025](0025-updates-need-no-cleanup.md)) | Rewriting every note on update |
| Needs you | Worked out, not stored: the note is open, not Ready to check, and its last reply asks. Any reply from the developer clears it | A new status: it would mix with New, In progress and Ready to check, and with the package's statuses |
| Waiting for an OK | Setting `agents.waitForPlanOk` (per app, on). The first turn's prompt says to find the cause without changing files, post findings and plan with `note reply --ask`, and end its turn. Only Claude Code sessions wait, since only they can be resumed | Claude Code's plan mode: a session in the background can't answer its prompts |
| Resuming | A reply in the note (the panel) resumes the note's latest session when it's Needs you, or ended without finishing the note: `claude --resume <session id> --bg --name <next turn>` in its folder, with a prompt that says to read the note again. The answer is never passed on the command line. Each turn has its own name (`…-t2`, `…-t3`) | Reusing the name: Claude Code lists ended sessions too, so the turn being followed could be mixed up |
| A session that waits | Run state `asking`, shown as **Needs you**; it holds no slot under `agents.maxRunning` and can be stopped | Counting it as working: ten waiting notes would block every other send |
| The panel | Replies as a chat, the asking reply outlined in amber with "Waiting for your OK", **OK, go ahead** beside Reply, live progress at the end; Needs you on the note, its row and the badge in amber, over the blue of a change | - |

## Consequences
- `claude --resume <id> --bg` is documented for Claude Code 2.1.257 and newer; whether `--name`
  renames the resumed session has to be tried on the owner's PC.
