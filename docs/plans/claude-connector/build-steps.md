# v1.2 Claude connector: build steps

One thread per step. Each gets a branch from `dev` and a squash-merged pull request into `dev`. See [proposal.md](proposal.md).

Each step's thread updates its status line when it lands: `[ ] not started`, `[~] in progress`, `[x] done (PR, commit)`.

## 1. Prove the sign-in with Claude
**Status:** [x] done: Claude Code signs in fully; the desktop app reached the permission page, and the rest of its sign-in is left to step 6

- A throwaway connector with one harmless action and made-up data, not merged.
- Try it from Claude Code on a local address, then from the Claude desktop app through a temporary tunnel, with the owner's OK for the tunnel.
- **Done when:** the three points under "Confirmed in step 1" are answered in the proposal, and the plan is adjusted if any answer changes it.
- ⏸ Only if an answer adds work for developers.

## 2. One set of report rules (`feedback`)
**Status:** [x] done ([PR 90](https://github.com/zachddraper/Reviewist/pull/90))

- Move list, read, reply and status out of `feedbackHandler` into shared functions. A reply can be saved with the author `agent`, only from the server.
- **Done when:** the existing feedback tests pass unchanged, and new ones cover an agent's internal and public reply.

## 3. The sign-in (`feedback-connector`)
**Status:** [~] in progress (pull request open, not merged)

- The access store's shape, the permission page, passes, renewal, both kinds of registration, and the reviewer check on every request.
- **Done when:** tests cover the full sign-in and refuse each of these: a code used twice, a renewal used twice, a wrong return address, a missing or wrong proof, an expired pass, a pass for another app, someone who isn't a reviewer, a reviewer whose rights were taken away, and the permission page pressed from another site.

## 4. The actions (`feedback-connector`)
**Status:** [~] in progress (pull request open, not merged)

- List, read (with the screenshot), internal note, reply to the user, and status. The `replyToUsers` setting. The `reviewist/feedback/connector` entry, with the MCP library bundled.
- **Done when:** tests cover each action, both `replyToUsers` settings, a report whose text tries to give instructions, oversized input, and older and newer versions of the standard. The entry imports no Node.

## 5. What people see (`feedback-template`)
**Status:** [~] in progress (pull request open, not merged). Drawn in Figma (page "Claude connector (v1.2)"), the owner said yes on 2026-12-31, and built as drawn

- Figma first: the permission page, the Claude label on replies, and Disconnect Claude. Phone and desktop, light and dark.
- **Done when:** the screens match Figma, and an e2e test signs in, replies as Claude, shows it to the user and disconnects.

## 6. Example app and guide
**Status:** [~] in progress (pull request open, not merged). Tried with Claude Code 2.1.358 against the built example; the owner's own try is still to come

- The Next.js example gets the connector. The table and functions for Postgres, the README, `docs/reviewing-reports.md` and the agent guide cover setup, privacy and turning it off.
- **Done when:** setup works by following the guide alone, with Claude Code. The Claude desktop app comes later, with the same connector.
- ⏸ The owner tries it in Claude Code (the owner's pick, 2026-12-31; the plan said the desktop app, which needs a public address).

## 7. Security review and docs
**Status:** [ ] not started

- A separate review of the sign-in and the actions, with every finding fixed or put to the owner.
- Module catalog, the new decision record, release notes for v1.2.0, and the items under "Not in v1.2" saved as ideas.
- **Done when:** type-check, lint and tests pass, and no serious finding is open.
- The release into `main` waits for the owner's OK.
