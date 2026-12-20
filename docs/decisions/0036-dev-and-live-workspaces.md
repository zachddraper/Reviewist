# 0036: Dev and Live workspaces in the notes panel
- **Status:** accepted, built in v1.1.0 (PRs 71 to 80); its Setup row is changed by [0037](0037-guided-live-set.md)
- **Date:** 2026-12-19
- **Decided by:** the owner (2026-12-19), case by case; plan in [docs/plans/live-workspace/](../plans/live-workspace/proposal.md), shipping in v1.1.0

Supersedes part of [0028](0028-live-tab.md): the reviewer key may now send (Developer notes), and the
single Live tab becomes the Live workspace.

## Decision
| Topic | Choice | Turned down, and why |
|---|---|---|
| Windows | The notes panel has two identical windows, **Dev** and **Live**, with a tab each in the header. Tab cycles between them, except while typing. | One list with Local/Live tags: they're different versions of the app |
| What each holds | Dev: notes marked in Dev (`reviewist/`). Live: the live app's reports plus notes marked in Live, both in the live app's store | A `reviewist/live/` folder: two places for live records |
| Marking in Live | The R badge never runs on the live site. The developer runs a local copy of live, switches to Live and marks; the note goes through the route with the reviewer key | A badge on the live site for the developer |
| Key may send | Saved as a report by Developer, seen by reviewers only, with code detail. Never labelled `reviewist` (no agent run); code detail left out on a public GitHub repository | The key read-only (0028): a developer couldn't keep a live note |
| Marker | Red LIVE label, red edge round the panel, red R badge | Label only |
| Live's tabs | Open (New, Being looked at), Archived (Fixed, Won't do), Sessions | One list with chips |
| Setup | `connect` asks for the live feedback address when the app uses the package, makes the key and prints the host line; the Live tab always shows, with "Live isn't set up yet" until then | Setup by commands only |
| Dev server's Report button | Not shown in Reviewist | Dev notes tagged Report |
