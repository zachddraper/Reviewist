# 0009: Dev auto-update reloads Reviewist by itself and says so from the badge
- **Status:** accepted; a server-side change now restarts Reviewist's own server by itself, see [0013](0013-updates-and-releases.md)
- **Date:** 2026-12-13
- **Decided by:** the owner, during the step 4 review

Supersedes the "How the owner hears", "Clicking it" and "What's left by hand" rows of
[0006](0006-dev-auto-update.md). The rest of 0006 stands.

## Decision
| Topic | Choice | Why |
|---|---|---|
| After an update is pulled and built | The overlay swaps in the new bundle by itself, without a click. It keeps the mark, marking, and any unsaved note. The app's page isn't reloaded | The owner asked for updates to apply by themselves |
| When it waits | While a note is being written, the notes list is open, or a finger or mouse is pressed; it goes as soon as none is true | Never cuts off typing, reading or a drag |
| How the owner hears | "Reviewist updated" with a green dot comes out of the badge in the Notes pill's place for 3 seconds, then goes back in, like the Next.js badge's own status | The owner's request: a badge saying it updated |
| What's left by hand | When server parts changed, "Restart reviewist dev" with an amber dot stays out of the badge at rest until restarted. While marking, Notes takes its place. Pressing it hides it for the tab | A reload can't change what runs inside `reviewist dev` |
| An update that stopped | Still a notice that says why and can be closed | Unchanged from 0006 |
| Loops | Each new bundle is tried once per tab; if the overlay served is still older, it doesn't reload again | A wrong bundle can't make the page reload for ever |
| A stuck update | `npm install` and `npm run build` are stopped after 10 minutes, and the updater waits on a process's exit, not only on its output closing. A check that finds another update running says so in the terminal | On the owner's PC an update stalled with no message |

The design is the "Update pills" board on the Figma page "Overlay (as built)".
