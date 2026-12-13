# 0001: Foundations
- **Status:** accepted
- **Date:** 2026-12-12
- **Decided by:** owner

## Decision
| Topic | Choice | Turned down, and why |
|---|---|---|
| Attachment | In front of the dev server, adding the overlay to every page | Browser extension: not available on phones as is. Script inside the app, or passing through its dev server: goes down with the app. Forking Next.js: every release would need merging, and it would only work for Next.js |
| Where it runs | The owner's PC, reached through the app's own address | GitHub Pages: can't receive or store notes, and can't reach the PC without a relay. Cloud: notes and screenshots would leave the PC |
| Notes | Files in the reviewed project's `reviewist/` folder, ignored by git | Database, or copies in both places: two sources of truth |
| Database | SQLite for settings, apps, agents and a note index that can be rebuilt | Postgres: another service to install and depend on |
| Access | No sign-in. Reviewed app's address: that app's notes only. Everything else: the PC only | Password or pairing: more setup than the risk calls for |
| Stack | TypeScript on Node, React for screens | |
| License | MIT. Others fork; only invited people can push here | |

## Why
Notes must survive the reviewed app breaking, setup should be one command, and nothing
should leave the PC unless the owner sends it.

## Consequences
- Anyone who can open the dev app can add, read, reply to and close that app's open notes,
  so Reviewist must never run on a public address.
- Deleting a project folder, or `git clean -x` in it, deletes its notes. The owner accepted
  this; there is no backup.
