# 0012: Light checks for dev, full checks for releases
- **Status:** accepted
- **Date:** 2026-12-13
- **Decided by:** the owner

Changes the "Module to `dev`" and "Checks" rows of [0002](0002-version-control.md); the rest
of 0002 stands.

## Decision
| Topic | Choice |
|---|---|
| Pull requests to `dev` | GitHub runs a light check on Ubuntu only: type-check, lint and unit tests (`check.yml`). The pull request is squash-merged as soon as it is green |
| Agents' own time on checks | Threads don't run the check suites themselves; they try the change where it matters and leave the suites to GitHub |
| Pull requests to `main` (releases) | The full check: Ubuntu and Windows, with the full-flow browser tests (`release-check.yml`), green before merging |

## Why
The owner wants step merges into `dev` to be quick and agents not to spend their time on
checks. Windows-only and full-flow problems are still caught before a release.
