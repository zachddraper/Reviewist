# 0033: How agents work on a note: reproduce first, then a fixed reply
- **Status:** accepted; live reports are no longer given to agents, by [0038](0038-remove-the-live-window.md)
- **Date:** 2026-12-18
- **Decided by:** the owner (2026-12-18): agents should reproduce the problem before working, and
  the instructions should also cover using the whole note, the root cause, a test, checking in the
  running app, staying in scope, asking when unclear and one reply format

Adds to [0010](0010-agents.md), [0027](0027-chat-in-the-note.md), [0028](0028-live-tab.md) and
[0029](0029-agent-on-new-issues.md); nothing is superseded.

## Decision
Every prompt Reviewist gives an agent for a note or a live report (Send, Copy prompt, the resume
after an answer), the guide for agents, and the GitHub agent workflow's instructions say to:

1. Use the whole note: text, page, code location, marked HTML and screenshot, not only the words.
2. Reproduce the problem before changing code (the page, a test or a command), and say how, or
   that it couldn't and why.
3. Find and name the root cause, not only the symptom.
4. Where it can, add a test that fails before the fix and passes after it.
5. Check the fix in the running app, the same way it reproduced the problem.
6. Fix only that note; anything else it notices becomes a new note (`note add`).
7. Ask in the note when it's unclear what's wanted, instead of guessing.
8. Reply in one shape: **Reproduced, Cause, Changed, Check, Risks** once done, and
   **Reproduced, Cause, Plan, Risks, OK to go ahead?** when it waits for an OK.

While waiting for an OK, reproducing uses only what's already there (the running app, the
project's tests, a command); no files are created until the plan is OK'd.

| Turned down | Why |
|---|---|
| A separate setting for each rule | They are how any good fix is made; one more switch per rule adds choices nobody needs |
| Before and after screenshots in this change | A reply can't carry images yet; how they're attached is still open with the owner |
