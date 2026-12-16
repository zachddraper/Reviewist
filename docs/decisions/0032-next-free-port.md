# 0032: A taken default port moves to the next free one
- **Status:** accepted
- **Date:** 2026-12-16
- **Decided by:** the owner (2026-12-16): when port 3000 is taken, Reviewist should find another port, as Next.js does on its own

Adds to the plan's "Reviewist takes over the address the app already uses"; nothing is superseded.

## Decision
`reviewist dev` (and so `npm run dev` in a connected app) listens on the app's port. When nobody
chose that port (it's the framework's default, such as 3000 for Next.js) and it's taken, Reviewist
tries the next ports one at a time (3001, 3002, up to 20 more) and prints the address it picked:
"Port 3000 is in use, so the app is on port 3001 instead." A restart of Reviewist's server after an
update keeps that port.

A port the developer chose (`--port`, a port flag in the dev command, or `PORT`) stays an error
when it's taken, as Next.js does with `-p`, since sign-in and phone bookmarks depend on it.

The "already in use" message was also printed twice (once by Reviewist's server, once by
`reviewist dev`); it's printed once now.
