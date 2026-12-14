# 0023: `reviewist disconnect` undoes connect
- **Status:** accepted
- **Date:** 2026-12-14
- **Decided by:** the owner

Adds to [0001](0001-foundations.md); nothing is superseded.

## Decision
| Topic | Choice | Why |
|---|---|---|
| What it undoes | The "dev" script goes back to the app's own command; the app, its settings and its agent sessions leave the database | A clean way out, the reverse of connect |
| The notes | Kept unless the person, in a terminal, types the note count to delete the whole `reviewist/` folder (a y/N question when it has no notes). Without a terminal they are always kept | The folder is the one source of truth; deleting it is the owner's call, like clearing the archive |
| Asking | Asks y/N in a terminal; elsewhere needs `--yes` | Same as connect |
| Sessions still going | Refuses until they are stopped | Their worktrees and replies belong to the app |
| The Reviewist package | Not removed: `npm uninstall --global reviewist` does that | One command, one job |
