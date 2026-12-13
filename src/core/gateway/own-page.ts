/**
 * Reviewist's own page, shown when the dev server can't answer. It carries the overlay, so
 * the problem can still be saved as a note, and reloads into the app once it's back.
 */
const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

export function ownPage(reason: string, overlayTag: string): string {
  return `<!doctype html>
<html lang="en">
<head>${overlayTag}
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>App not responding · Reviewist</title>
<style>
  body { font: 16px/1.5 system-ui, sans-serif; margin: 0; min-height: 100vh; display: grid; place-items: center; background: #f6f6f4; color: #222; }
  main { max-width: 32rem; padding: 2rem; }
  h1 { font-size: 1.4rem; margin: 0 0 .5rem; }
  code { background: #e8e8e4; padding: .1rem .3rem; border-radius: 4px; }
  @media (prefers-color-scheme: dark) { body { background: #1b1b1a; color: #eee; } code { background: #333; } }
</style>
</head>
<body>
<main>
  <h1>The app isn't responding</h1>
  <p>Reviewist couldn't reach the dev server: <code>${escape(reason)}</code></p>
  <p>Check the terminal where it runs. This page goes back to the app by itself once the server is up.
  You can still save a note about this.</p>
</main>
<script>
  (function poll() {
    fetch("/__reviewist/status", { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (s) { if (s.devServer === "up") location.reload(); else setTimeout(poll, 1000); })
      .catch(function () { setTimeout(poll, 2000); });
  })();
</script>
</body>
</html>
`;
}
