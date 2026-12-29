# 0019: Releases publish themselves, and the README keeps up
- **Status:** accepted
- **Date:** 2026-12-14
- **Decided by:** the owner, after releasing v1.0.0 by hand ("How can we prevent having to update
  that in the future?", "What about the read me?")

Changes the "Publishing" row of [0013](0013-updates-and-releases.md); the rest of 0013 stands.

## Decision
| Topic | Choice | Why |
|---|---|---|
| Tagging and publishing | No tag by hand. When a merge reaches `main` and `package.json` holds a version with no release yet, `release.yml` builds, packs, tags that commit `vX.Y.Z` and publishes the GitHub release with `docs/releases/vX.Y.Z.md`. Without that notes file it fails and says so | Agents may not push tags or edit releases, so v1.0.0 needed the owner at the keyboard. Merging the release pull request, which already needs the owner's OK, is now the only step |
| Fixing release notes | On every push to `main` or `dev`, each published release's page is set to its notes file if they differ. A fix to `docs/releases/vX.Y.Z.md` fixes the page | Nobody edits a release page by hand |
| Starting a release | Set the version in `package.json` and add its notes file on `dev`, then open `dev` → `main`; merge once the full release check is green and the owner says go | The version and notes are reviewed like any change |
| README | A pull request that changes what people see or type (screens, commands, setup, install) updates the README in the same pull request (CLAUDE.md). `src/app/readme.test.ts`, part of `npm run check`, fails when a command in `reviewist help` isn't in the README's Commands section | A rule alone is easy to miss; the check catches the most common case, a new command |

## Not included
- Checking the README's text against screens; only commands are checked.
- Version numbers set by a tool from the changes; the version is set by hand when a release starts.
