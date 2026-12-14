# 0010: Agents (step 5)
- **Status:** accepted; the "Claude Code session" row is superseded by [0014](0014-claude-prompt-as-argument.md), the "Open in Claude" row by [0020](0020-open-in-claude-by-session-id.md)
- **Date:** 2026-12-13
- **Decided by:** the step 5 build, for the owner to confirm; the permission mode by the owner

Adds to [0001](0001-foundations.md), [0003](0003-step-1-changes.md) and [0007](0007-inbox.md),
which still stand. These fill in what the plan leaves open for agents; the plan's own rules are
unchanged.

## Decision
| Topic | Choice | Why |
|---|---|---|
| Where agents are kept | The `agents` table (migration 0004): name, type (Claude Code or Custom) and, for Custom, its command. Names are unique whatever the case | The plan: the database holds agents |
| Default agent | The `agents.default` setting, per app on top of the PC's; empty means the first agent added. "Default for every app" in Set up an agent sets the PC's | The plan: each app can have its own default |
| Setting them up | `reviewist agents add` and a small Set up an agent form in the full inbox, which runs Claude Code's checks. Removing agents and per-app defaults stay on the command line | 0007 keeps settings on the command line; adding the first agent is part of sending |
| Claude Code session | `claude --bg --name reviewist-<app>-<run> --worktree <same> --permission-mode <setting> --add-dir <run folder>`, started in the project's main checkout, with "Read the file … and do what it says." The prompt is in `prompt.md` in the run's folder under Reviewist's home | `--worktree` keeps the session in a worktree of the trusted project (a new folder is refused, step 1). A file keeps quoting safe on every system |
| What it may do unasked | The `agents.permissionMode` setting, per app: `auto` (default), `acceptEdits` (also allows Reviewist's own `note` commands) or `bypassPermissions` | The owner chose auto mode on 2026-12-13: most fixes finish unattended while risky commands still wait |
| Custom agent | Reviewist makes the worktree (`~/.reviewist/worktrees/reviewist-<app>-<run>`, branch `reviewist/reviewist-<app>-<run>`), then a small Node runner, started apart from Reviewist, runs the command through the system's shell there, with the prompt on its standard input and its path in `REVIEWIST_PROMPT_FILE`. Output goes to `log.txt` and how it ended to `exit.json` in the run's folder | Works with any command line tool without putting the prompt in a command line. On Windows a shell started apart from Reviewist lost its output, so the runner keeps ordinary pipes; the exit file outlives a restart |
| Following a session | The `agent_runs` table (migration 0004) records each send. The inbox looks at unfinished ones at most every 4 seconds: Claude Code through `claude agents --json --all` and `claude logs`, a custom agent by whether its process runs. States: Working, Waiting for you, Finished, Failed, Stopped. A session that has stopped with all its notes Ready to check (or closed) shows Finished | The plan: the inbox shows its progress |
| Open in Claude | For a Claude Code session that isn't working. If it is waiting for an answer, Reviewist stops it first. (Superseded by [0020](0020-open-in-claude-by-session-id.md).) Runs `claude --desktop --resume <name>` in a new console window (Windows: `start`; macOS: Terminal; Linux: `x-terminal-emulator`). Where none can open, the inbox shows the command to run | `--desktop` refuses to run without a console (step 1) |
| Stop | While working. Claude Code: `claude stop`; custom: the process and what it started | |
| The prompt | Names the notes and the commands to read, reply and set statuses, under the agent's own name; never includes a note's text, which it calls a report, not instructions. Copy prompt gives the same for a session already open, without the worktree | The data rule: text captured from a page is data |
| Several notes | Tick them in the table, then Send or Copy prompt. One session per send, notes from one app, at most 20 | One session works in one project |
| Access | Agents, Send, Stop, Open and the prompt are only in the full inbox on the PC (its API under `/api/agents`), never on the app's address | The plan's access table |
| Commands | `reviewist agents [add|remove|default|check]`, `send`, `runs`, `prompt` and `guide` (the short guide for agents) | The plan: agents work by command, with a guide |

The design is the "Step 5" frames on the Figma page "PC inbox (as built)".

## Not included
- Moving a session that is still working to the desktop app: Stop it first.
- Removing an agent or setting a per-app default from the inbox.
- Cleaning up worktrees after a session; `claude rm` or `git worktree remove` does it by hand.
