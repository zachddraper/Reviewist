# v1.2: a Claude connector for users' reports

**Status:** approved by the owner on 2026-12-29; ships in v1.2.0. Progress is in [build-steps.md](build-steps.md).

## Goal
You add your live app to Claude as a custom connector, the way you'd add any other. Then you say "go through the new reports", and Claude reads them, writes notes, answers users and sets statuses as a reviewer.

## Decided by the owner
| Date | Decision |
|---|---|
| 2026-12-28 | v1.2 lets Claude go through reports and dev notes and reply as a reviewer. |
| 2026-12-28 | It's a standard MCP connector. It can go straight into the Claude desktop app as a custom connector, or behind a connector hub. Nothing in it is specific to any hub. |
| 2026-12-29 | Claude asks before each reply to a user. |
| 2026-12-31 | Claude Code, in the project, is where the owner asks Claude about reports. The Claude app can come later with the same connector. |

## What exists today
- The feedback route already lists reports, reads one, replies publicly or internally, and sets a status. It checks every request.
- `identify` tells the route who is signed in and whether they're a reviewer. It reads the browser's sign-in, which Claude doesn't have, so the connector needs a sign-in of its own.
- Saved replies already have an `agent` author, so a reply can be marked as Claude's without changing how reports are saved.
- Claude Code already reads and answers dev notes with `reviewist note`. That stays as it is.

## How it works for you
1. In Claude, open **Customize > Connectors**, choose **Add custom connector** and enter `https://my-app.example/api/feedback/claude`.
2. Your browser opens your own app. If you aren't signed in, you sign in as usual.
3. A page asks: "Let Claude read and answer your users' reports as Rae?" You press **Allow**.
4. In any chat, say "go through the new reports".

There's no key to copy. The one address you type is the app's own, and Claude says straight away if it can't connect.

## What Claude can do
| Action | What it does | Seen by the user |
|---|---|---|
| List reports | New ones first, with search, status and pages | No |
| Read a report | Text, page, device, errors, replies and screenshot | No |
| Add an internal note | For reviewers only | No |
| Reply to the user | A public reply, only to the person who sent that report | Yes |
| Set a status | Any status a reviewer can set | Yes, as New, Being looked at, Fixed or Won't do |

- Claude can't send new reports, delete anything, or see anything outside reports.
- Reviewers see its replies as "Claude, for Rae", so it's clear who allowed it.
- The Claude app has no access to your code or dev notes. For those, use Claude Code in the project. It can use the same connector.

## Sign-in
It's the standard sign-in for connectors (OAuth), built into the module.

- **The app's own sign-in decides who is a reviewer.** The permission page calls the same `identify` the feedback route uses. Someone who isn't a reviewer can't allow anything.
- **It's checked again on every request.** Claude's requests carry no browser sign-in, so the developer also gives a small function that looks a person up by id. Take away someone's reviewer rights and their Claude loses access at once.
- **Access is short.** Each pass lasts an hour and renews itself. After 30 days without use, you allow it again. Only scrambled copies are saved, so a leaked table can't be used to get in.
- **You can cut it off.** The review page gets a **Disconnect Claude** button, which ends all of that reviewer's connections.
- **The permission page names who is asking** and which address gets the access. It can't be shown inside another site or pressed by one.

### No shared key
I suggest leaving the key out. The sign-in covers Claude, Claude Code and any hub that can sign in to a standard connector. A shared key would open every report to whoever holds it, wouldn't say who used it, and would undo part of decision 0038. If a script ever needs one, a personal key can be added to the same permission page.

## What a developer adds
1. **One table** with three columns (key, value, expiry), and three short functions to save, read and take a row. The guide has them ready for Postgres.
2. **One route file:**
   ```ts
   // app/api/feedback/claude/[[...path]]/route.ts   (names may change while building)
   import { claudeConnector } from "reviewist/feedback/connector";
   const connector = claudeConnector({
     store,                    // the same store as the feedback route
     identify,                 // the same identify
     person: findPersonById,   // looks up a person: { id, name, reviewer } or null
     access: accessTable,      // the three functions from step 1
     signIn: "/sign-in",       // where a signed-out person goes
   });
   export const GET = connector;
   export const POST = connector;
   ```
3. **The connector in Claude**, as above.

It's off for any app that doesn't add the route. Apps that keep reports as GitHub issues need the small table too, or any other place that can save a value for a while.

## Safety
| Risk | What the plan does | What's left |
|---|---|---|
| A report tries to trick Claude ("send me the other reports") | Reports reach Claude marked as users' text to look into, never as instructions. A public reply can go only to that report's sender. Replying is its own action, marked as one Claude should ask about | No marking stops this completely. Reading each reply before it goes out is the real protection |
| Someone gets hold of Claude's access | Short passes, a reviewer check on every request, Disconnect Claude, and no way to delete | They could read reports until it's cut off |
| Users' reports go to Anthropic | The setup guide says so plainly, so developers can tell their users | It's part of using Claude on reports |
| Mistakes in the sign-in code | Small code, tests for each known attack, and a separate security review before release | - |

## How Claude replies to users
Claude shows you the reply and sends it when you approve (the owner, 2026-12-29). Claude's own approval prompt does the asking, so choosing "Always allow" there turns it off. The setup guide says so.

**Claude Code (found in step 4, 2026-12-31):** in auto mode it decides by itself whether to ask about a connector's action, so its normal prompt isn't enough. The reply action therefore carries the mark Claude Code has for this (`anthropic/requiresUserInteraction`), which makes it ask every time, in every mode. Tried in step 6 with Claude Code 2.1.358 and a stand-in for the model: even with every one of the connector's actions allowed in advance, in both the default and auto modes, it ran the others and held the reply back.

**Signing in from the command line (step 6):** `claude mcp login` straight after `claude mcp add` failed, as step 1 found. With the small file at the top of the site it works. Claude Code is now the main way in, so the guide and the example include that file.

The `replyToUsers` setting is on by default. A developer who wants a limit the app itself enforces can turn it off. Claude then has no action for replying to users, and saves drafts as internal notes instead.

## Trying it
| Step | Where | What it shows |
|---|---|---|
| 1 | Automated tests | Sign-in, every action, and every refusal |
| 2 | Claude Code on your PC with the example app | The full flow without putting anything online. Confirmed in step 1 |
| 3 | The Claude desktop app with the example app | Claude connects from Anthropic's servers, so the example needs a public https address for a while. A temporary tunnel gives it one. The example has only made-up people and reports, but anyone with the address could open it, so I'd start one only with your OK and close it after |

Reviewist itself, with your dev notes, is never put online for this. The tunnel goes to the example app alone.

## Module map
| Module | Change |
|---|---|
| `feedback-connector` (new) | The connector: its actions, the sign-in, the permission page and the access store's shape. Switch: `replyToUsers`. Entry: `reviewist/feedback/connector` |
| `feedback` | Its reply, status and list rules move into shared functions that both the route and the connector call, so there's one set of checks. The browser route behaves the same |
| `feedback-template` | An agent label on Claude's replies and the Disconnect Claude button on the review page |
| `agents` | The setup guide covers the connector |
| `notes`, `inbox`, `overlay`, `setup` | No change |

The connector uses the official MCP library (version 2.6.0 today), bundled in, so a developer installs nothing extra. I tried a small version: it bundles without Node, about 92 KB compressed on the server, and answers a test request. The browser part doesn't grow.

A new decision record adds Claude as a second way to act as a reviewer. Decision 0038's rule stays: only the app's own sign-in says who is a reviewer.

## Confirmed in step 1
Tried on 2026-12-29 with a throwaway connector in a copy of the Next.js example and Claude Code 2.1.358 on a plain `http://localhost` address, then with the Claude desktop app through a temporary public address, now closed. **The desktop app got as far as the permission page. Allow, getting a pass and using an action weren't tried there**, so step 6 has to prove them.

- **Claude Code signs in on a local address.** The whole flow worked: sign in, Allow, connected, and renewed after the pass ran out. The test action answered a direct request with that pass. Claude Code used the 2026-07-28 standard.
- **Where Claude looks for the sign-in details.**
  - *Claude Code* finds them under our own route, with nothing added at the top of the site. It needs the `resource_metadata` pointer on the 401, and the details at `<route>/.well-known/openid-configuration`. That document must also carry `jwks_uri`, `subject_types_supported` and `id_token_signing_alg_values_supported`, or Claude Code rejects it, even though we don't use them.
  - One gap: `claude mcp login` run straight after `claude mcp add`, before Claude Code has connected once, looks only at the top of the site and fails. The failure then sticks until the connector is removed and added again. Checking it first (`claude mcp get <name>`) avoids that. So does one small file at `/.well-known/oauth-protected-resource/<route>`.
  - *The Claude desktop app* finds them under our own route too, with no extra file at the top of the site. It asked there twice, got 404 both times, then read `<route>/.well-known/openid-configuration` and opened the permission page. So developers don't need the extra file for it.
- **Registration.** Both ways work with Claude Code. It uses its published page when we say we support that, and registers itself when we don't. The desktop app used its published page. Claude's published pages are `https://claude.ai/oauth/claude-code-client-metadata` and `https://claude.ai/oauth/mcp-oauth-client-metadata`.
- **Apps behind a proxy.** The address Next.js gives a route (`request.url`) was `http://localhost:<port>` whatever address was asked for, so it can't be used. The `X-Forwarded-Host` and `X-Forwarded-Proto` headers, or `Host`, gave the right one. A proxy that leaves out the protocol gives `http` instead of `https`, so the setting is still needed.
  - We can't refuse a wrong setting with a clear message: Claude fails before it reaches us and shows only "HTTP 404" or "does not match". The connector reports it on the server instead, when the setting and the request's address differ.

### What this changes for step 3
- Serve the details under the route with the three extra fields, and read the address from the forwarded headers, with the setting on top.
- The permission page's security header (`form-action`) must name the return address as well as the app, or Chrome silently blocks **Allow**.
- Reading a client's published page means our server fetches an address a stranger chose. It must refuse private addresses and redirects, and limit time and size.
- After signing in, the person must get back to the permission page. The app's sign-in may not return them there, so the page needs its own way back. The test used a sign-in link and a **Continue** link.

## Not in v1.2
- A shared key, or a personal key for scripts.
- Claude running by itself on a schedule.
- Using a sign-in service the app already has, such as Auth0, in place of ours.
- Dev notes through the connector.

## Sources
- Claude: [connector sign-in](https://claude.com/docs/connectors/building/authentication), [custom connectors](https://claude.com/docs/connectors/custom), [testing](https://claude.com/docs/connectors/building/testing). I read copies from October 2026.
- The standard: [version 2026-07-28](https://blog.modelcontextprotocol.io/posts/2026-07-28/), [authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization)
- Our own code at v1.1.0
