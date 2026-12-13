# 0011: GitHub issues and Next.js errors (step 6)
- **Status:** proposed (the owner confirms with the step 6 pull request)
- **Date:** 2026-12-13
- **Decided by:** the owner chose to capture Next.js errors while marking; the rest by the step 6 build, for the owner to confirm

Adds to the plan's "GitHub issues" and "Next.js errors" sections, which still stand. These fill
in what the plan leaves open.

## Decision
| Topic | Choice | Why |
|---|---|---|
| Marking Next.js's errors | While marking, a press on Next.js's Issues pill or anything in its error popup marks it, and the note gets the error's kind, message, stack, file and line and the page. Outside marking, Next.js behaves as usual | The owner's choice, 2026-12-13 |
| Where the error comes from | The popup when it is open (Next.js has already mapped it to the source); else the newest error the page threw. Reviewist keeps those from before the app's own code runs | The popup also covers server and build errors; the page's own errors cover a shut popup |
| "Save as bug?" | When Next.js's issue count goes up, or its popup shows an error not offered before, a card by the button offers it: Not now, or Save as bug, which opens the note sheet with the error and Bug already filled in, marked on the popup or the Issues pill. Nothing is saved until Save. Each error, by its message, asks once per app in that browser. Setting `errors.offerSave` (per app, on) | The plan: each error asks once, nothing saved without a yes |
| In the note | A `## Error` section with the kind, message and stack: frames in the project's files mapped to the source, the rest counted. The code location and snippet point at where it was thrown. The popup's HTML is left out | An agent can go straight to the line; Next.js's own HTML isn't the app's |
| Which repository | The one the project's git remote `origin` names on GitHub. Without one, the preview says why and Create is off | No setting needed for the common case |
| The preview | In the full inbox only: repository, title and body, all but the repository editable. The body has the note, page, device, version, commit, tags, error, code location and snippet, and names the screenshot file; never the marked HTML | The plan |
| Posting | `gh issue create --repo … --title … --body-file <temporary file>` in the project's folder, when `gh auth status` succeeds. The note's front matter gets `issue: <address>` and the button becomes "View issue #N". Without `gh`, or signed out, the button reads "Open on GitHub" and opens GitHub's filled-in page (a long body is cut to fit and says where the whole note is); that note isn't linked | The plan; the body goes through a file so no text from a page is ever on a command line |
| Copy screenshot | Copies the note's screenshot as a PNG, which is what browsers can put on the clipboard | The plan |
| Agents | No command makes an issue: only the owner, in the inbox | The plan: no issue without the owner's OK |

The design is the "Step 6" items on the Figma page "Overlay (as built)" (the last two in each
theme's "Sheet, menu, notices, Show me") and the "GitHub issues" frames on "PC inbox (as built)".

## Not included
- Linking an issue made on GitHub's page by hand back to the note.
- Offering errors on frameworks other than Next.js.
