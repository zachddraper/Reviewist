# 0038: No Live window: developers review their users' reports their own way
- **Status:** accepted
- **Date:** 2026-12-28
- **Decided by:** the owner (2026-12-28): remove the Live window, keep everything else, and let
  developers set up their own way to review the notes their users leave

Supersedes [0028](0028-live-tab.md) and [0036](0036-dev-and-live-workspaces.md), the Live parts of
[0037](0037-guided-live-set.md) (the one `reviewist setup` command stays), and the Live tab in
[0024](0024-v1-1-feedback-and-agents.md) and [0033](0033-how-agents-work-on-a-note.md).

## Decision
| Topic | Choice | Turned down, and why |
|---|---|---|
| The two products | Reviewist on dev is only for the developer's own notes. The feedback package stands on its own inside the app, with no link between the two | A Live window joining them: a live address, a key and two kinds of notes to explain, for something the app can show by itself |
| Reviewing reports | The developer picks one of three ways: the ready-made page (`FeedbackReview`), a page of their own on the code tools (`createFeedback`), or their own database or GitHub issues. Guide: [reviewing-reports.md](../reviewing-reports.md), with all three in the Next.js example | One way for everybody |
| Who is a reviewer | Only the app's own sign-in says so (`identify`) | Keeping the reviewer key: only the Live window used it |
| Code detail on a report | No longer sent or accepted: a live app never knows it | Keeping the developer's report kind for nobody |
| Reports already saved | Still read. One saved as a Developer note stays visible to reviewers only | A migration for the developer |
| Agents on reports | Not started by Reviewist. Someone who keeps reports as GitHub issues can use their own workflow on them | `reviewist live` commands for agents |

## Consequences
- `reviewist live …`, the settings `feedback.source` and `panel.lastWindow`, and the `reviewerKey`
  option are gone. None was in a release.
- Reviewist never contacts a live app.
- The database columns that migration 0006 added stay, unused; old agent sessions on live reports
  aren't listed.
- Files a pre-release left in Reviewist's home (`live-keys/`, `live-shots/`) are unused and can be
  deleted.
