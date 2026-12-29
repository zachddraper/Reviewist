# 0039: Claude reviews users' reports through a standard connector
- **Status:** accepted; built in steps, see the [plan](../plans/claude-connector/proposal.md)
- **Date:** 2026-12-29
- **Decided by:** the owner (2026-12-28 and 2026-12-29): a standard connector that goes straight
  into the Claude app or behind a connector hub, asking before each reply to a user; the owner then
  approved the plan. The sign-in details were proposed in the plan

Adds to [0038](0038-remove-the-live-window.md); nothing is superseded. Its rule that only the app's
own sign-in says who is a reviewer stays.

## Decision
| Topic | Choice | Turned down, and why |
|---|---|---|
| How Claude reaches reports | An MCP connector inside the feedback package, at an address in the live app. Off unless the developer adds its route | Reviewist commands or a connector on the PC: a typed address and a link between Reviewist and the live app, which 0038 removed. GitHub issues: comments there never reach the user |
| Sign-in | The standard one for connectors (OAuth), on top of the app's own `identify`. The app is asked on every request whether the person is still a reviewer | A shared key: it opens every report to whoever holds it, doesn't say who used it, and custom connectors in the Claude app take keys only in a limited beta |
| Replies to users | Claude asks before each one, through its own approval prompt. `replyToUsers` can be turned off, and then Claude can only leave drafts as internal notes | Sending without asking: users write the report text, so a misleading one could get an answer nobody read |
| What the connector can do | List, read, internal note, public reply, status | Sending or deleting reports |

## Consequences
- The developer adds one small table for Claude's sign-ins, and a function that looks a person up.
- Choosing "Always allow" in Claude turns its question off; the app can't tell.
- Reports Claude reads go to Anthropic. The setup guide says so.
- The Claude app reaches only apps on the internet. Reviewist itself still never has a public address.
