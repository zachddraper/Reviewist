# 0003: Changes after step 1
- **Status:** accepted
- **Date:** 2026-12-12
- **Decided by:** owner

Adds to [0001](0001-foundations.md), which still stands.
Evidence: [step 1 findings](../plans/v1/step-1-findings.md).

## Decision
| Topic | Choice | Why |
|---|---|---|
| App's address | The gateway takes over the address the app already uses | Sign-in return addresses registered with Google and others keep working |
| Full inbox | Its own port on the PC, never shared | Tailscale passes phone requests on from the PC's own address, so the sender's address can't show who is asking |
| Code location | Looked up on the PC, with the component's name as the fallback | Safari's engine leaves out part of what the browser would need |
| Send to agent | Runs in the background, then moves to the Claude desktop app once it stops | A session started by command doesn't show in the desktop app while it works |
| Marks | A tap outlines the smallest component; marks stick to the page | Owner's feedback from the iPhone test |
