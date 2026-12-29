# 0022: A README in each project's reviewist/ folder
- **Status:** accepted
- **Date:** 2026-12-14
- **Decided by:** the owner

Adds to [0010](0010-agents.md); nothing is superseded.

## Decision
| Topic | Choice | Why |
|---|---|---|
| What | `reviewist connect` writes `reviewist/README.md`: a few lines on what the folder is, then the agent guide (`reviewist guide`) | Agents and people who open the project find how the notes work without knowing the command |
| Keeping it current | Rewritten when `connect` runs again and when Reviewist's server starts (so after an update too) | The guide changes with releases |
| User edits | The file starts with a marker line. Without it the README is the user's and is never touched | Never overwrite what someone wrote |
| Git | Follows the folder's `.gitignore` (setting `notes.trackInGit`) like the notes | - |
| Owner | `modules/agents`, next to the guide; `app/commands` and `app/serve` call it | `setup` can't import `agents` (agents imports setup) |
