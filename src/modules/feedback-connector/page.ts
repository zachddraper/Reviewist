/**
 * The page a reviewer sees when Claude asks for access, as plain HTML with no script. It names
 * who is asking and where the access goes. Everything in it that came from outside is escaped.
 */

import { darkColors, defaultFont, lightColors, type ThemeColors } from "../feedback-template/index.ts";

const escapes: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => escapes[c]!);

const vars = (c: ThemeColors) => `--bg: ${c.bg}; --text: ${c.text}; --muted: ${c.muted}; --soft: ${c.soft}; --hover: ${c.hover}; --border: ${c.border}; --field: ${c.field}; --primary: ${c.primary}; --on-primary: ${c.onPrimary}; --accent: ${c.accent}; --warn: ${c.warn};`;

/** The look of the Figma page "Claude connector (v1.2)", in the feedback template's own colors. */
const styles = `
:root { color-scheme: light dark; ${vars(lightColors)} --page: #f5f5f5; }
@media (prefers-color-scheme: dark) { :root { ${vars(darkColors)} --page: #000; } }
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; min-height: 100dvh; display: grid; place-items: center; padding: 16px; font: 14px/20px ${defaultFont}; background: var(--page); color: var(--text); -webkit-font-smoothing: antialiased; -webkit-text-size-adjust: 100%; }
main { width: 100%; max-width: 440px; min-width: 0; display: flex; flex-direction: column; gap: 16px; padding: 24px; background: var(--bg); border: 1px solid var(--border); border-radius: 12px; overflow-wrap: anywhere; }
h1, p, ul, dl, dd { margin: 0; }
header, .can { display: flex; flex-direction: column; }
header { gap: 4px; }
h1 { font-size: 18px; line-height: 26px; font-weight: 600; }
.can { gap: 6px; }
.can b { font-weight: 500; }
ul { padding-left: 20px; display: grid; gap: 4px; }
.muted, .small { color: var(--muted); }
.small, dt { font-size: 13px; line-height: 19px; }
dl { display: grid; gap: 12px; padding: 12px; background: var(--soft); border-radius: 8px; }
dt { color: var(--muted); }
dd { margin-top: 2px; font-weight: 500; }
.warn { color: var(--warn); }
.actions { display: flex; gap: 8px; }
button, .button { flex: 1; min-height: 44px; display: inline-flex; align-items: center; justify-content: center; padding: 0 16px; border: 1px solid var(--field); border-radius: 8px; font: inherit; font-weight: 500; text-align: center; background: var(--bg); color: var(--text); text-decoration: none; cursor: pointer; }
button:hover, .button:hover { background: var(--hover); }
.main, .main:hover { background: var(--primary); border-color: var(--primary); color: var(--on-primary); }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
`;

/** An answer that holds a page. `returnsTo` is where pressing its button leads, which browsers check too. */
export async function pageResponse(body: string, options: { title: string; status?: number; returnsTo?: string }): Promise<Response> {
  const nonce = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>${escapeHtml(options.title)}</title>
<style nonce="${nonce}">${styles}</style>
</head>
<body>
<main>
${body}
</main>
</body>
</html>`;
  return new Response(html, {
    status: options.status ?? 200,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      // Nothing may load, run or frame this page. Chrome also checks where a form's answer
      // redirects, so the return address has to be named or Allow does nothing there.
      "content-security-policy": `default-src 'none'; style-src 'nonce-${nonce}'; form-action ${options.returnsTo ? `'self' ${new URL(options.returnsTo).origin}` : "'none'"}; base-uri 'none'; frame-ancestors 'none'`,
      "x-frame-options": "DENY",
      "x-content-type-options": "nosniff",
      // Not no-referrer: that would also hide where the button was pressed, which is checked.
      "referrer-policy": "same-origin",
    },
  });
}

/** The card's top: the app's own address, so a reviewer sees where they are, and what this is. */
const heading = (address: string, title: string) => `<header>
<p class="small">${escapeHtml(new URL(address).host)}</p>
<h1>${title}</h1>
</header>`;

/** "Something's wrong" with no way on, so a broken link never sends anyone anywhere. */
export const problemPage = (address: string, message: string, status = 400) =>
  pageResponse(`${heading(address, "This connection can't go on")}\n<p>${escapeHtml(message)} Go back to Claude and try connecting again.</p>`, { title: "Can't connect", status });

/** For someone who isn't signed in, or isn't a reviewer. `back` is this same page. */
export const signInPage = (options: { address: string; signIn: string; back: string; signedInAs?: string }) =>
  pageResponse(
    `${heading(options.address, options.signedInAs === undefined ? "Sign in first" : "You need to be a reviewer")}
<p>${options.signedInAs === undefined ? "Claude wants to connect to this app's reports. Only a reviewer can allow that." : `You're signed in as ${escapeHtml(options.signedInAs)}, who can't review this app's reports. Sign in as a reviewer to go on.`}</p>
<p>Signing in opens a new tab. Come back here when you're done.</p>
<div class="actions">
<a class="button" href="${escapeHtml(options.back)}">Continue</a>
<a class="button main" href="${escapeHtml(options.signIn)}" target="_blank" rel="noopener">Sign in</a>
</div>`,
    { title: "Sign in to connect Claude" },
  );

/** The question itself. */
export function allowPage(options: { address: string; ticket: string; client: string; site?: string; person: string; returnsTo: string; local: boolean; replyToUsers: boolean }): Promise<Response> {
  const host = escapeHtml(new URL(options.returnsTo).hostname);
  const name = escapeHtml(options.client);
  // A name nobody vouches for stands in quotes: it's what the app calls itself.
  const who = options.site ? name : `“${name}”`;
  const { replyToUsers } = options;
  return pageResponse(
    `${heading(options.address, `Let ${who} read ${replyToUsers ? "and answer " : ""}your users' reports as ${escapeHtml(options.person)}?`)}
<div class="can">
<b>It can:</b>
<ul>
<li>Read every report and what was said</li>
<li>Write internal notes${replyToUsers ? " and reply to users" : ""}</li>
<li>Set a report's status</li>
</ul>
<p class="muted">It can't ${replyToUsers ? "" : "reply to users, "}send new reports or delete anything.</p>
</div>
<dl>
<div><dt>Who's asking</dt>${options.site ? `<dd>${name}, published by ${escapeHtml(options.site)}</dd>` : `<dd class="warn">An app that calls itself ${who}. We can't check that.</dd>`}</div>
<div><dt>Where the access goes</dt><dd>${options.local ? `This computer (${host}). Only allow it if you just started connecting from here.` : host}</dd></div>
</dl>
<form class="actions" method="post" action="${escapeHtml(`${options.address}/authorize`)}">
<input type="hidden" name="ticket" value="${escapeHtml(options.ticket)}">
<button name="answer" value="deny">Don't allow</button>
<button class="main" name="answer" value="allow">Allow</button>
</form>
<p class="small">You can end this at any time with Disconnect on your review page.</p>`,
    { title: "Connect Claude", returnsTo: options.returnsTo },
  );
}
