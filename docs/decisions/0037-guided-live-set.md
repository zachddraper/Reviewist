# 0037: One `reviewist setup` command, which also sets up Live and finds the key itself
- **Status:** accepted; only the "One command" row still applies, the Live parts are superseded by [0038](0038-remove-the-live-window.md)
- **Date:** 2026-12-20
- **Decided by:** the owner (2026-12-20), after trying `reviewist live set` on the Next.js example
  and not knowing what to enter or that the hidden prompt was waiting for the key. He chose that
  `setup` replaces `connect`

Changes the Setup row of [0036](0036-dev-and-live-workspaces.md): Live is set up by `reviewist setup`.

## Decision
| Topic | Choice | Turned down, and why |
|---|---|---|
| One command | `reviewist setup` does everything `connect` did, then sets up Live when the app uses the feedback package. `reviewist connect` stays as an older name that runs `setup` | `setup` calling `connect` then Live (two names for the same thing); keeping `connect` and adding Live to it |
| Live in `setup` | Asked only in a terminal: the live app's feedback address (Enter skips) or `github:owner/repo`. It makes the reviewer key, saves it on the PC, and prints the one line for the host's settings. When the address is the app itself on this PC (such as the Next.js example), it writes `REVIEWIST_REVIEWER_KEY` to the app's `.env.local` instead | Setup by commands only |
| No feedback package | `setup` says the app doesn't use the feedback package and how to add it, and skips Live | Asking for an address that can't work |
| The reviewer key | Found by itself: `REVIEWIST_REVIEWER_KEY` in the app's `.env.local` / `.env`, or the key `reviewist live key` made for this app. Asked for only when none is found, and the typed key is shown, not hidden | Always asking, with the key hidden (only guards against someone watching the screen) |
| `reviewist live set` | Stays for changing the live address later, and finds the key the same way; `--key` still works for scripts | Removing it |
