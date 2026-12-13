# 0007: The inbox (step 4)
- **Status:** proposed (built for the owner's step 4 review)
- **Date:** 2026-12-13
- **Decided by:** the step 4 build, for the owner to confirm at the review pause

Adds to [0001](0001-foundations.md) and [0003](0003-step-1-changes.md), which still stand.
These fill in what the plan leaves open; the plan's own rules are unchanged.

## Decision
| Topic | Choice | Why |
|---|---|---|
| Where the full inbox runs | A page on `http://localhost:4747`, the `inbox.port` setting. `npm run dev` starts it when the port is free, so one inbox covers every app; `reviewist inbox` starts it alone | The plan's own port, never shared. No second terminal to remember |
| Who can reach it | It listens on the PC's loopback address only, answers only to `localhost`, `127.0.0.1` or `[::1]` as the host, and every API call needs Reviewist's header from its own page | Phones and other computers can't connect; a web page open in the PC's browser can't use it, and a renamed address (DNS rebinding) is refused |
| Notes in the app's pages | The button, then **Notes** (shown while marking), opens a list of the app's open notes. The list and the new-note sheet open on Reviewist's button the way Next.js's menu opens on its badge: a 9 px gap, lined up with the button's outer edge, sized to their content, with the menu's 12 px corners, border and shadow. They grow out of the button and shrink back into it. They open upward, or downward when the button is in the top half of the screen; there the Notes button sits beside Reviewist's button, toward the middle, instead of up into the badge. All asked for by the owner on 2026-12-13. Each has Reply, Show me, Close note, and Reopen when it is Ready to check or Won't do. Tabs **Open** and **Archived**, each with its count; Archived lists the app's closed notes, which open read-only with Reopen (asked for by the owner on 2026-12-13, so closed notes can be reopened on the phone). The full inbox has the same two tabs in place of "Show closed" | The plan's access table: this app only, Reply, Show me, Close, Reopen. Mark mode already holds Reviewist's controls, and the right-click menu stays as the plan lists it |
| Limits on the app's address | Enforced by the gateway's routes: that app's notes only; closed notes can only be read and reopened; no status changes, other apps, settings, clearing the archive or agents. The plan's access table now lists Archived in the app and leaves only clearing the archive to the PC. Reading needs Reviewist's header too | The plan says to enforce limits in the gateway, not by hiding buttons |
| Reopen | Sends a note back to New with a reply that says why. Works for a closed note (it leaves the archive), and for one that is Ready to check or Won't do (it stays where it is) | On the phone a fix is usually checked while it's Ready to check, before anyone closes it |
| Won't do | A status set in the full inbox. The note stays open, not archived | Only Closed moves a folder to the archive in the plan |
| Reply author | "Owner", from the inbox and from the app's pages | There's no sign-in, and the plan gives no name |
| Show me | The full inbox opens the app's page in a new tab through `/__reviewist/show/<id>`, which leaves the ID in that tab's session storage and opens the note's page. The overlay draws the mark in another colour and shows a card with the original screenshot. An item is found again by its selector, then the element around it closest to the mark's size; a box, or an item that isn't there, keeps the saved position. Open notes only | The app's address and sign-in stay as they are, and the app's own URL is never changed |
| The app's address for Show me | The apps table remembers the port `reviewist dev` last used (migration 0003). Show me is off while the app isn't running | The inbox runs apart from each app's gateway |
| May be outdated | The file named in the note's code location differs from the note's commit, uncommitted changes included (`git diff`). Checked at most every 5 seconds per file | The plan: needs git and a known file, never changes the status |
| Hand edits | The full inbox refreshes every 4 seconds while it's visible, reading the notes folders each time. No database index yet | Notes folders are the one source of truth; an index can come when lists get long |
| Clear archive | In the full inbox, per app, on the Archived tab: it asks with the count, and deletes only if the count is still the same | The plan's confirmation, and nothing is deleted if a note was closed meanwhile |
| Button and the badge's menu | The button lines up with the badge's end by the screen's edge, not its middle, so it stays put when the badge widens into an issues pill. It follows the badge frame by frame, so it keeps up while the badge is dragged and moves as soon as the menu opens or closes. It is held from the same screen edge as the badge (from the bottom when the badge is at the bottom), so on an iPhone it moves with the badge while Safari's bars shrink during scrolling instead of lagging. While the Next.js badge's menu is open, the button pivots around the badge: level with it, beside it on the side away from the screen's edge, with the same gap to the badge, 9 px like Next.js's menu. Asked for and confirmed by the owner on 2026-12-13. Replaces that part of 0004's "Button and the Next.js badge" row | It stays next to the badge, not the menu |
| Screens | The full inbox in React, bundled by esbuild with the overlay. The notes list in the app is plain DOM inside the overlay, like the rest of it | 0001 picks React for screens; 0004 keeps React out of the app's pages |

## Not included
- A settings page in the inbox. Settings stay on the command line for now.
- Show me for a closed note. Reopen it first.
