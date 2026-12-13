# 0002: Version control
- **Status:** accepted; the checks for `dev` changed in [0012](0012-light-checks-for-dev.md)
- **Date:** 2026-12-12
- **Decided by:** owner

## Decision
module branch -> `dev` -> `main` (first release, tagged `v1.0.0`)

| Topic | Choice |
|---|---|
| Repo | One public GitHub repo, public from the start |
| `main` | Released code only; just the foundation files until the first release |
| `dev` | Where finished modules come together; pull requests go here by default |
| Branches | One short-lived branch per module or task, created from `dev` |
| Parallel work | One git worktree per thread |
| Module to `dev` | Pull request, squash merge, after the checks pass |
| Checks | Type-check, lint and tests pass, and the module works in a running app |
| `dev` to `main` | Regular merge with the owner's OK, then tag. Publishing the release triggers the update notice |
| Urgent fixes | Branch from `main`, merge to `main`, then merge `main` back into `dev` |
| Never in the repo | Code snippets, screenshots or data from a private app being reviewed. Tests use the sample apps in `examples/` |
| `ideas/` | Ignored by git |

## Why
GitHub's automatic checks are free on public repos. Squashing a module gives one clean
commit; a regular merge into `main` keeps the two histories from drifting apart.
The overlay's marking and screenshot code starts from the owner's own private app. That
code is copied on purpose, with anything specific to that app removed.
