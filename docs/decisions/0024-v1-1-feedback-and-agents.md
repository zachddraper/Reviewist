# 0024: v1.1: feedback from live apps, chat in the note, Live tab, agent on new issues
- **Status:** accepted (the owner approved the plan, 2026-12-15); the Live tab is removed by [0038](0038-remove-the-live-window.md)
- **Date:** 2026-12-15
- **Decided by:** the owner, case by case (2026-12-14 and 2026-12-15)

Adds to [0001](0001-foundations.md) and the v1 plan's goal ("dev and review builds only").
Changes 0001's "notes: files in the project's `reviewist/` folder" for reports from live apps.

## Decision
| Topic | Choice | Turned down, and why |
|---|---|---|
| Live apps | A library in the developer's app lets its users report a bug or a change and talk with the developer. Reviewist's own server still runs only on dev | Shipping the overlay to live: it's a dev tool, and needs no code in the app |
| UI | Headless, plus an optional, customizable React template based on the notes panel | UI only: developers want their own look. Headless only: every developer rebuilds the same screens |
| Where reports live | Where the developer chooses: their own database, GitHub issues, or both. Dev notes stay in `reviewist/`. Each note or report lives in one place only | Copying live reports into `reviewist/`: two copies drift apart |
| GitHub key | Only on the developer's server | In the browser: any user could read it |
| Who sees what | Users see their own reports and public replies; reviewers the developer picks see all. Enforced on the server | Hiding buttons only |
| Fixing | Only on dev, from the notes panel. The live app never starts changes | Reviewers starting agents from live: the owner wants the package to be only a channel between users and the developer |
| Agent chat | Each note sent to Claude is its own session that talks in the note and waits for an OK on its plan | One session for many notes: harder to follow |
| Agent on issues | Claude's GitHub Action, offered on connect, started only by the `reviewist` label that dev issues get | Starting on every issue: users' text would reach an agent that can push |

## Consequences
- Users' text and screenshots now reach the developer's own storage; the developer owns that
  data and its privacy.
- A new decision is needed before any part of Reviewist's own server runs on a public address.
