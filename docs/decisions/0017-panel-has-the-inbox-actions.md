# 0017: The notes panel has the inbox's actions
- **Status:** accepted
- **Date:** 2026-12-14
- **Decided by:** the owner ("Everywhere, phone too", 2026-12-14)

Changes the "Limits on the app's address" row of [0007](0007-inbox.md) and the plan's access
table; the rest of 0007 stands.

## Decision
| Topic | Choice | Why |
|---|---|---|
| What the notes panel can do | On any device that opens the app: everything the full inbox does to a note of that app. Status, Show me, Close, Reopen and Reply; Send to an agent (the app's default, or another picked from a menu) and Copy prompt; the note's agent sessions with Stop and Open in Claude; a GitHub issue from the note, with its title and text to edit, posted with GitHub's tool on the PC or opened on GitHub's filled-in page | The owner wants the same options in the panel as in the full inbox, on the phone too |
| Still only on the PC | Setting up and removing agents and choosing the default, other apps, settings, clearing the archive and updates | Setup belongs with the PC's settings; the panel says "Set up an agent in the inbox on your PC" when there is none |
| Limits, in the gateway | Every call from the app's address is held to that app: notes must be its own, sessions must be for its notes, and its list of sessions and defaults shows only that app. Reading and changing still need Reviewist's header, so only a page on the app's own address can ask | The plan: limits in the gateway, not by hiding buttons |
| Trade-off | Anyone who can open the app's dev address (for example a phone on the owner's tailnet) can start an agent on the PC and post an issue | The owner chose this knowingly over "only on the PC itself" |
| Layout in the panel | Status menu, Show me and Close note in one row, then the agent row (Send, agent menu, Copy prompt), the note's sessions, Create GitHub issue (which opens the form in place), then the reply box and Reply | Figma: "Phone 390 (dark): note with every inbox option" |
