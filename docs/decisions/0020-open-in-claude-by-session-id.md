# 0020: Open in Claude resumes by the full session id
- **Status:** accepted
- **Date:** 2026-12-14
- **Decided by:** the owner's report from his PC: Open in Claude flashed a console that said the command needed a session id

Supersedes the "Open in Claude" row of [0010](0010-agents.md). The rest of 0010 stands.

## Decision
| Topic | Choice | Why |
|---|---|---|
| Session id | Reviewist asks `claude agents --json --all` for the session by its `name` and uses its `sessionId` (the full id) and `cwd`. If it isn't listed, the newest transcript in Claude Code's folder for the session's worktree gives the id. With no id, the panel says so and no console opens | `claude --resume` takes a session id, not the `--name` Reviewist gives the session |
| Command | Once the process has ended: `claude --desktop --resume <session id>`, run in the session's worktree, in a new console window | `--desktop` refuses to run without a console |
| A session whose process is alive | Open in Claude never stops a session. While `claude agents` lists a `pid` for it (working, waiting, or done but not yet ended), it opens with `claude attach <id>` in a console, to watch it. `--resume` is used only once the process has ended, since it refuses a live one. Open in Claude shows for working sessions too | The owner wants to watch what a session is doing, not end it |
| Stop | `claude stop` gets the session's short id, looked up by name | That's what it takes |
| A failing command | The console stays open until a key is pressed (Windows: `pause`; Linux: Enter; macOS Terminal keeps the window) | The window closed before the message could be read |
| Session states | Read from the documented `state` field (working, blocked, done, failed, stopped), then `status` | The fields are now documented |
