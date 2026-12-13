# Step 1 findings

Tested 2026-12-12 on Windows 11 with Node 26.13, Next.js 16.4.6 (Turbopack) and React 19.3.0,
on `examples/nextjs` and on the first real app. Browsers were Chromium and WebKit, the engine
Safari uses, both on the PC. The gateway was about 70 lines of Node with no packages.

| # | Question | Answer |
|---|---|---|
| 1 | Sign-in and live reload through the gateway | **Yes** on the PC. iPhone: **not tested yet** |
| 2 | Button survives a crash, a compile error and a stopped server | **Yes** |
| 3 | Component, file and line of a marked item | **Yes** in Chromium, **partly** in Safari's engine |
| 4 | Button follows the Next.js badge, or uses its own corner | **Yes** |
| 5 | Command-started Claude session shows in the desktop app | **Not by itself.** Hand-off not proven |
| 6 | iPhone long-press and hold-then-drag | **Not tested yet** |

## 1. Gateway
- **Sample app:** signed-out redirect, sign-in, cookie after reload and sign-out all worked.
  An edit appeared without losing the counter's value. No hydration warnings.
- **First real app:** the signed-out redirect worked, a test session for its demo user stayed
  signed in, and Google sign-in started with the gateway's own address as the return address.
  Live reload behaved the same with and without the gateway.
- **Not tested:** finishing a real Google sign-in. It needs the owner and an address registered
  with Google.
- **Phone-style address:** Next.js refused the live reload connection from any address but
  localhost, and the page never became clickable. It worked once the gateway replaced the
  `Origin` header on Next.js's own dev requests (`/_next`, `/__nextjs`).

## 2. Button when things break
Present and on top in every case. Tested on both apps unless marked.

| Case | What the page showed |
|---|---|
| Page crashes in the browser | Next.js error page, with our button |
| Error on the server; root layout throws (sample) | Next.js error page. React removed our button and it put itself back |
| Compile error | Next.js error overlay, with our button |
| Dev server stopped, or never started (sample) | Our own page, with the button |
| Broken `next.config` (sample) | Our own page, because the server exits |
| Server starts again (sample) | Our page reloaded into the app by itself |

If the server stops while a page is open, the page stays as it was and nothing says so.

## 3. Code location
- React's development data names the component and where it was written, for browser and
  server components. Source maps turn that into file and line.
- **Chromium:** own file and line for 58 of 60 items sampled on the first real app. All 58 were
  checked against the source: 57 show that tag, and one uses a variable tag name. The other two
  resolved to a parent component's line.
- **Safari's engine:** own line for 10 of the same 60. It leaves file addresses out of
  server component traces and drops some frames. All 60 still gave component names and the line
  where a parent component is used.
- **Fallback:** looking the component's name up in the build output found the right file and
  line for all 5 components tried in the sample. Not tried on the first real app; two components
  with the same name would give two matches.
- **Box:** the smallest element around everything the box touches gave the right component for
  a box in one row, over two rows and over two cards (sample).
- Next.js's own lookup address rejected browser files, so the gateway read the source maps.

## 4. Next.js badge
The button followed the badge to all four corners, stayed beside it when it widened to show
errors, and stayed on top with its menu open. With the badge removed, turned off in config, or
on our own page, it used the bottom-right corner. The badge is found through Next.js internals,
so an update could break that; the corner is the safety net.

## 5. Claude desktop app
Installed: Claude Code 2.1.330, desktop app 19.9903.1.

| Way to start | Result |
|---|---|
| `claude --bg "..."` | Started without a window. Not in the desktop app's session list. Refused in a folder Claude hasn't been told to trust |
| `claude -p "..."` | Failed: the command-line tool isn't signed in on this PC, though the desktop app is |
| `claude --desktop --resume <id>` | Documented way to move a session into the desktop app. Refused without a real terminal window, then stopped at "requires signing in" |
| `claude://code/new?folder=...` | The desktop app builds this link itself. Not opened. Docs cover only the SSH form, where the prompt is filled in and never sent |

The [docs](https://code.claude.com/docs/en/desktop) say the app's own session view leaves out
sessions started from the terminal.
To finish this test the owner runs `claude auth login`, then the hand-off is tried again.

## 6. iPhone gestures
A test page is ready and passed a rehearsal with emulated touch in Chromium: long-press, tap,
box and scroll. That says nothing about the iPhone's own menu or text selection.

## Changes the plan needs
1. **Gateway:** replace `Origin` on Next.js's dev requests, or phones get a dead page.
2. **Gateway:** take over the address the app already uses, so sign-in return addresses
   registered with Google and others keep working.
3. **Access:** "the PC itself" can't be judged by where a request comes from. Tailscale passes
   phone requests on from the PC's own address. Give the full inbox its own port that is never
   shared. This follows from how Tailscale forwards; it wasn't tested.
4. **Capture:** look up code on the PC, not in the browser, and fall back to the component's
   name. On iPhone, promise component and file; the line may be where the component starts.
5. **Overlay:** put the button back if the page removes it, and say when the server has stopped.
6. **Agents:** replace "a session started by Send to agent shows in the desktop app" with one of:
   - start in the background, with an "Open in Claude" step (needs the hand-off to pass)
   - open the desktop app with the prompt filled in, and the owner presses send
7. **Setup:** check that the command-line tool is signed in and the folder is trusted.

## Not covered
Next.js with webpack, older versions, and apps whose security policy (CSP) blocks added scripts.
The first real app only reports policy problems and doesn't block them.
