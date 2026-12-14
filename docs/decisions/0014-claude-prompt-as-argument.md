# 0014: Claude Code gets the prompt as its argument
- **Status:** accepted
- **Date:** 2026-12-14
- **Decided by:** the owner's report from his PC: Send to Claude failed with "Added folder not trusted: C:\Users\…\.reviewist\runs\1"

Supersedes the "Claude Code session" row of [0010](0010-agents.md). The rest of 0010 stands.

## Decision
| Topic | Choice | Why |
|---|---|---|
| Claude Code session | `claude --bg --name reviewist-<app>-<run> --worktree <same> --permission-mode <setting> "<prompt>"`, started in the project's main checkout. No `--add-dir`. The prompt still goes in `prompt.md` in the run's folder under Reviewist's home, as a record | Claude Code refuses a folder added with `--add-dir` unless that folder is trusted too, and each run had a new one. The project itself is already trusted |
| Quoting | The prompt uses single quotes only, and none of `" % ^ & | < >`, so it passes as one argument on every system. When `claude` is a `.cmd` file on Windows, which runs through its shell, line breaks become spaces | A Windows shell would change those characters or end the command at a line break |
