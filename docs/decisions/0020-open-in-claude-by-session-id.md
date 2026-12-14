# 0020: Open in Claude resumes by the full session id
- **Status:** accepted
- **Date:** 2026-12-14
- **Decided by:** the owner's report from his PC: Open in Claude flashed a console that said the command needed a session id

Supersedes the "Open in Claude" row of [0010](0010-agents.md). The rest of 0010 stands.

## Decision
| Topic | Choice | Why |
|---|---|---|
| Session id | Reviewist asks `claude agents --json --all` for the session by its `name` and uses its `sessionId` (the full id) and `cwd`. If it isn't listed, the newest transcript in Claude Code's folder for the session's worktree gives the id. With no id, the panel says so and no console opens | `claude --resume` takes a session id, not the `--name` Reviewist gives the session |
| Command | `claude --desktop --resume <session id>`, run in the session's worktree, in a new console window | `--desktop` refuses to run without a console |
| A session whose process is alive | `claude agents` lists a `pid` while a session's process is alive, even once it's done, and `--resume` refuses it ("running in the background … `claude stop` first"). Reviewist runs `claude stop <id>` (the short id; that keeps the conversation), waits up to 10 seconds for it to end, then resumes in the desktop app. If it won't end, the console runs `claude attach <id>` instead. `claude stop` always gets the short id, looked up by name | The owner's PC showed that message for a finished session |
| A failing command | The console stays open until a key is pressed (Windows: `pause`; Linux: Enter; macOS Terminal keeps the window) | The window closed before the message could be read |
| Session states | Read from the documented `state` field (working, blocked, done, failed, stopped), then `status` | The fields are now documented |
