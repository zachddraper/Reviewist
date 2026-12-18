# 0034: Screenshots on a reply (`note reply --screenshot`)
- **Status:** accepted
- **Date:** 2026-12-18
- **Decided by:** the owner (2026-12-18) chose a `--screenshot` option on `note reply`, so agents
  can show the fix before and after ([0033](0033-how-agents-work-on-a-note.md)); the details below
  were chosen while building it and are for the owner's review

Adds to [0027](0027-chat-in-the-note.md) and [0033](0033-how-agents-work-on-a-note.md); nothing is superseded.

## Decision
| Topic | Choice | Turned down, and why |
|---|---|---|
| The command | `note reply <id> ... --screenshot FILE`, given up to 4 times | `--before`/`--after`: fixes some replies don't fit (one picture, or three) |
| Caption | The file's name without its extension, first letter capital: `before.png` shows as Before | A separate `--caption`: one more flag to pair with each file |
| What's kept | PNG or JPEG only, checked by the file's first bytes, up to 10 MB each; saved in the note's folder as `reply-1.png`, `reply-2.jpg` and so on. A refused file saves nothing | Any image type: SVG can carry scripts, and the panel only serves PNG and JPEG |
| In NOTE.md | A `#### Screenshots` part of the reply, one `![Caption](file)` line each, before any added mark | Front matter: replies don't have their own |
| In the panel | Side by side under the reply text, each with its caption; a click opens the picture popup. Figma: "Chat in the note (v1.1)" page, the "done" phone frames | - |
| Agents | Told to save before.png and after.png in a temporary folder, never in the repository, and attach them when they can take screenshots | Committing them: the repository may be a private app's |
| Live reports | Not covered: their replies live in the live app's store, which has no pictures on replies | - |
