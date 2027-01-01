/**
 * The page a reviewer sees when Claude asks for access, as plain HTML with no script. It names
 * who is asking and where the access goes. Everything in it that came from outside is escaped.
 */

const escapes: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (c) => escapes[c]!);

const styles = `
:root { color-scheme: light dark; }
body { margin: 0; min-height: 100vh; display: grid; place-items: center; font: 16px/1.5 system-ui, sans-serif; background: Canvas; color: CanvasText; }
main { box-sizing: border-box; width: 100%; max-width: 440px; padding: 24px; }
h1 { font-size: 22px; line-height: 1.3; margin: 0 0 12px; text-wrap: balance; overflow-wrap: anywhere; }
p, li { margin: 0 0 12px; overflow-wrap: anywhere; }
ul { margin: 0 0 12px; padding-left: 20px; }
form, .actions { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 20px; }
button, .button { box-sizing: border-box; min-height: 44px; padding: 10px 20px; border: 1px solid CanvasText; border-radius: 8px; font: inherit; background: Canvas; color: CanvasText; text-decoration: none; cursor: pointer; }
.main { background: CanvasText; color: Canvas; }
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

/** "Something's wrong" with no way on, so a broken link never sends anyone anywhere. */
export const problemPage = (message: string, status = 400) =>
  pageResponse(`<h1>This connection can't go on</h1>\n<p>${escapeHtml(message)}</p>\n<p>Go back to Claude and try connecting again.</p>`, { title: "Can't connect", status });

/** For someone who isn't signed in, or isn't a reviewer. `back` is this same page. */
export const signInPage = (options: { signIn: string; back: string; signedInAs?: string }) =>
  pageResponse(
    `<h1>${options.signedInAs === undefined ? "Sign in first" : "You need to be a reviewer"}</h1>
<p>${options.signedInAs === undefined ? "Claude wants to connect to this app's reports. Only a reviewer can allow that." : `You're signed in as ${escapeHtml(options.signedInAs)}, who can't review this app's reports. Sign in as a reviewer to go on.`}</p>
<p>Signing in opens a new tab. Come back here when you're done.</p>
<div class="actions">
<a class="button main" href="${escapeHtml(options.signIn)}" target="_blank" rel="noopener">Sign in</a>
<a class="button" href="${escapeHtml(options.back)}">Continue</a>
</div>`,
    { title: "Sign in to connect Claude" },
  );

/** The question itself. */
export function allowPage(options: { action: string; ticket: string; client: string; site?: string; person: string; returnsTo: string; local: boolean; replyToUsers: boolean }): Promise<Response> {
  const host = new URL(options.returnsTo).hostname;
  const who = escapeHtml(options.client);
  const from = options.site ? `${who} is published by <strong>${escapeHtml(options.site)}</strong>.` : `This app calls itself ${who}. We can't check that.`;
  const to = options.local
    ? `The access goes to an app on <strong>this computer</strong> (${escapeHtml(host)}). Only allow it if you just started connecting from here.`
    : `The access goes to <strong>${escapeHtml(host)}</strong>.`;
  return pageResponse(
    `<h1>Let ${who} read ${options.replyToUsers ? "and answer " : ""}your users' reports as ${escapeHtml(options.person)}?</h1>
<ul>
<li>It can read every report, write internal notes${options.replyToUsers ? ", reply to users" : ""} and set statuses.</li>
<li>It can't ${options.replyToUsers ? "" : "reply to users, "}send new reports or delete anything.</li>
<li>You can end this at any time with Disconnect Claude on your review page.</li>
</ul>
<p>${from}</p>
<p>${to}</p>
<form method="post" action="${escapeHtml(options.action)}">
<input type="hidden" name="ticket" value="${escapeHtml(options.ticket)}">
<button class="main" name="answer" value="allow">Allow</button>
<button name="answer" value="deny">Don't allow</button>
</form>`,
    { title: "Connect Claude", returnsTo: options.returnsTo },
  );
}
