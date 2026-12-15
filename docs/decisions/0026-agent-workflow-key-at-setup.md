# 0026: The agent workflow is opt-in, and setup takes the Claude key
- **Status:** accepted
- **Date:** 2026-12-15
- **Decided by:** the owner ("the dev should decide if they want to set that up and then provide
  the key when the package is installed")

Changes "Agent on issues" in [0024](0024-v1-1-feedback-and-agents.md): Reviewist no longer only
says how to add the key; it asks for it. The rest of 0024 stands.

## Decision
| Topic | Choice | Turned down, and why |
|---|---|---|
| Whether to set it up | The developer chooses when connecting; off by default | On by default: it spends their Claude usage |
| The key | Asked for at setup, typed in hidden, saved straight to the repository secret with GitHub's command-line tool. Never written to a file, the database or a log | Only explaining how to add it: an extra manual step. Keeping it in Reviewist: a secret Reviewist would have to guard |
| Without GitHub's command-line tool | Setup says how to add the secret by hand | - |
| The Claude GitHub app | Setup links its install page; the developer approves it | Installing it for them: GitHub requires the owner's approval |
