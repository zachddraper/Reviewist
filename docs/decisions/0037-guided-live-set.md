# 0037: `reviewist live set` guides the setup and finds the key itself
- **Status:** accepted
- **Date:** 2026-12-20
- **Decided by:** the owner (2026-12-20), after trying `reviewist live set` on the Next.js example
  and not knowing what to enter or that the hidden prompt was waiting for the key

Changes the Setup row of [0036](0036-dev-and-live-workspaces.md): setup isn't only through `connect`.

## Decision
| Topic | Choice | Turned down, and why |
|---|---|---|
| `reviewist live set` with no address | A guided setup, asked only in a terminal: the live app's feedback address (or `github:owner/repo`), the same questions `connect` asks. When the app doesn't use the feedback package (no `reviewist` dependency importing `reviewist/feedback/server`), it says so and how to add it, and stops | Keeping it as a bare command that needs the address and key up front |
| The reviewer key | Found by itself: `REVIEWIST_REVIEWER_KEY` in the app's `.env.local` / `.env`, or the key `reviewist live key` made for this app. It asks only when it finds none, and the typed key is shown, not hidden | Always asking, with the key hidden (only guards against someone watching the screen) |
| `reviewist live set <address>` and `--key` | Still work as before, for scripts | Removing them |
