# 0018: The notes panel is the only inbox
- **Status:** accepted
- **Date:** 2026-12-14
- **Decided by:** the owner ("No lets just give all the funtionality to the other inbox and get rid of
  the full inbox", and "Terminal commands" on where setup goes, 2026-12-14)

Replaces the full inbox on the PC from [0007](0007-inbox.md) and [0016](0016-inbox-list-and-note.md),
and the "Full inbox on the PC" parts of [0015](0015-bigger-notes-panel.md) and [0017](0017-panel-has-the-inbox-actions.md).
The notes panel's own rules in those records stand.

## Decision
| Topic | Choice | Why |
|---|---|---|
| The full inbox | Removed: no page or port on the PC (`inbox.port` and `reviewist inbox` are gone) | The owner wants one inbox, the panel in the app |
| What the panel gains | Search, status chips with counts, checkboxes to choose several notes for Send or Copy prompt, a Sessions tab with the app's agent sessions (Stop, Open in Claude, its notes), and a notice when a release is out | Everything the full inbox did to an app's notes now happens in the panel |
| Setting up agents | `reviewist agents add/remove/default/check` on the PC | Anyone on the owner's tailnet, or any script on the app's page, can reach the panel, and the server can't tell those from the PC. Adding a command that runs on the PC must stay on the PC |
| Updates | The panel says a release is out, with a link to what changed. `reviewist update --install` installs it; running `reviewist dev` processes switch to it on their next page load | Same reason: the app's address only reads what's on offer |
| Clearing the archive | `reviewist archive clear [--app FB]`, which asks for the count to be typed in a terminal | It deletes for good |
| Lost | One list across every connected app; each app's panel shows only its own notes | Accepted with the change |
| Limits, in the gateway | The app's address answers `GET updates` (current version, install kind, release on offer) and nothing else of updates; agent setup routes are never answered there | The plan: limits in the gateway, not by hiding buttons |
| Look | Figma "Overlay (as built)": "Desktop 2560 (dark): notes panel with everything the PC inbox had" and "List column, Sessions tab (dark)". The "PC inbox (as built)" page is removed | Figma first |
