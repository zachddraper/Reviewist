# 0029: The agent on new issues: how connect sets it up
- **Status:** accepted
- **Date:** 2026-12-15
- **Decided by:** built to the v1.1 plan ([0024](0024-v1-1-feedback-and-agents.md)) and [0026](0026-agent-workflow-key-at-setup.md), which the owner approved; the details below were chosen in build step 6 and are for the owner's review

Adds to [0024](0024-v1-1-feedback-and-agents.md), [0025](0025-updates-need-no-cleanup.md) and [0026](0026-agent-workflow-key-at-setup.md); nothing is superseded.

## Decision
| Topic | Choice | Turned down, and why |
|---|---|---|
| When connect asks | Only in a terminal, and only for a project whose `origin` is on GitHub. `--yes` and scripts never set it up. Connecting again asks again while the workflow isn't there | A flag to set it up from a script: the key would have to come from a file or a variable, which 0026 rules out |
| The key | Typed in raw mode, so nothing is echoed; passed to `gh secret set` on its standard input, never as an argument. A `sk-ant-oat…` token from `claude setup-token` is saved as `CLAUDE_CODE_OAUTH_TOKEN`, anything else as `ANTHROPIC_API_KEY`; the workflow passes both secrets, and the action uses whichever exists | Asking which kind it is: one more question for something the key already says |
| Order | The key is saved first and the workflow written after, so a no, an empty key or a failed save leaves nothing behind | Writing the file first: a failed save would leave a workflow that can't run |
| The label | Issues created with `gh` carry `reviewist`; Reviewist makes the label if it's missing, and sends the issue without it if it can't. GitHub's filled-in page asks for it too | Only labelling when the workflow is set up: the plan says dev issues carry it |
| Waiting for OK | Tag mode with `label_trigger: reviewist`; the instructions (issue text is data, plan first, no code until OK, branch and pull request, never merge) are appended to Claude's system prompt. The OK is a comment with `@claude` on a `reviewist` issue, by a person (not a bot) | A custom prompt: it turns off the action's own progress comment and branch handling |
| Keeping it current | The file's first line holds a fingerprint of the rest. Each start of `reviewist dev` replaces an untouched one with this version's, and says to commit it; an edited one is left alone | A marker line the developer must delete to keep edits (as the notes README): easy to miss for a file in the repository |
