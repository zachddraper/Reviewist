# v1.1 build steps

> **Changed 2026-12-28:** the Live tab and Live window described here were removed before v1.1.0
> was released. See [decision 0038](../../decisions/0038-remove-the-live-window.md).

Each step: its own thread, a branch from `dev`, a pull request to `dev` merged when the light
check is green. UI goes through Figma first. Every step follows the plan's "Updates never need
cleaning up" rule and tests updating from the previous release where it changes what Reviewist
puts in an app. Plan: [plan.md](plan.md).

1. **Report shape and the server part.** The report and reply shapes (shared with notes, with
   `public`/`internal`), input checks, the GitHub issue layout from the `save-bug` skill, `FeedbackStore`, `feedbackHandler` with `identify` and the
   access rules, `githubIssuesStore`.
   **Done when** tests cover every check and access rule (a user can't read another user's report
   or an internal reply; only reviewers list all), and a GitHub stand-in receives a well-formed issue.
2. **Browser part.** Make click and tap capture its own piece in `capture`, used by the overlay
   and the package; move error keeping into `capture`; hide text field values in screenshots;
   `createFeedback`, `capture`, `send`, `mine`, `reply`. The `reviewist/feedback` and
   `reviewist/feedback/server` entries in the built package, with types.
   **Done when** the sample app sends a report through the handler into a test store, and e2e
   shows the screenshot has no typed text or password.
3. **Template.** ⏸ Figma first: Report button, report sheet with point-at, the user's inbox, the
   review page, phone and desktop, light and dark: one component per piece that resizes itself,
   bottom sheets, 44pt tap targets, and an offset so it never covers the app's own fixed buttons
   or tab bar. One provider to mount it, with `enabled`. Then `reviewist/feedback/react`, each piece
   switchable and themed.
   **Done when** the sample app uses the template end to end on phone and desktop sizes, and
   matches Figma. Pause: the owner tries it.
4. **Chat in the note.** Session replies in the note, waits for OK, resumes on reply, live
   progress, "Needs you" on the note and the badge. Figma first.
   **Done when** a note sent to a stand-in Claude posts a plan, waits, resumes on "OK", and ends
   Ready to check; e2e on phone and desktop sizes.
5. **Live tab.** ⏸ Figma first. Reading through the live app's route with a reviewer key
   kept on the PC, the `feedback.source` setting, reading and replying to reports,
   Send to Claude on a report with an internal chat.
   **Done when** a report sent from the sample app shows in the Live tab, a reply reaches the
   user's inbox, and an internal reply never does. Pause: the owner tries it.
6. **Agent on new issues.** Connect asks whether to set it up (off by default). On yes, it asks
   for the Claude key (hidden), saves it as the repository secret with GitHub's command-line
   tool, writes the managed workflow file and links the Claude GitHub app. Dev issues get the
   `reviewist` label.
   **Done when** connect writes a valid workflow only on yes, the key reaches a `gh` stand-in and
   is in no file, database row or log, issues from dev carry the label while package reports
   don't, and saying no leaves nothing behind.
7. **Docs and release.** Module catalog, decision 0024 accepted, README section on the package,
   release notes, then v1.1.0 with the owner's OK.
   **Done when** the release check is green and the package installs into a fresh app.
