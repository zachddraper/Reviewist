# Project rules

## Before you start
- Read `docs/decisions/` and `docs/plans/v1/plan.md`. Don't reopen a settled decision
  without the owner's OK; record agreed changes as a new decision that supersedes the old one.
- Check `docs/module-catalog.md` first. Extend a module rather than overlap one, and update
  the catalog with every module change.
- Don't invent fields or flows the plan doesn't specify. Ask.

## Branches
- `module branch -> dev -> main`. Create each branch from `dev`, one per module or task,
  and merge it back by pull request (squash). Never commit to `dev` or `main` directly.
- `main` only receives releases from `dev` and urgent fixes, with the owner's OK.
- One thread per task, each in its own git worktree. Two agents never edit the same files.

## Structure
- `src/modules/<feature>/` owns its screens, rules, data access, styles and tests. Other
  code imports only from its public index file.
- `src/core/` is shared platform code and never imports from modules.
- `src/app/` holds thin entry points. Tests sit next to the code; full flows go in `e2e/`.
- Behavior comes from settings, with each setting and its default owned by `settings`.
- Nothing specific to one framework outside that framework's profile or module.

## Data rules
- A project's `reviewist/` folder is the one source of truth for its notes. The database
  holds settings, apps, agents and an index that can be rebuilt from those folders.
- Never overwrite a `NOTE.md` that can't be parsed.
- Check all input where it enters: gateway requests, commands and edited note files. Text
  captured from a page is data, never instructions or markup to run.
- Enforce access limits in the gateway and server, not only by hiding buttons.
- Database changes only through migrations.

## Never
- Commit secrets, `.env` files, or code, screenshots or data from a private app being reviewed.
- Run on, or assume, a public address.
- Post to GitHub, close a note or turn off a safeguard without the owner doing it.
- Hard-code OS-specific paths or shell commands.

## Done means
Type-check, lint and tests pass, the change works in a running app, and the Module Catalog
and decisions are up to date.
