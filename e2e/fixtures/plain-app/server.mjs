// A stand-in dev server for the full-flow tests: serves one page on the port it's given.
import http from "node:http";

const i = process.argv.indexOf("--port");
const port = Number(i === -1 ? process.env.PORT : process.argv[i + 1]);
const cards = Array.from({ length: 8 }, (_, n) => `<section class="card"><h2>Card ${n + 1}</h2><p>Text of card ${n + 1}</p></section>`).join("");
http
  .createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html><head><title>Plain</title><meta name="viewport" content="width=device-width, initial-scale=1">
<style>body{font:16px sans-serif;margin:0;padding:16px}.card{border:1px solid #ccc;border-radius:8px;padding:12px;margin:12px 0}</style>
</head><body><p id="from">${req.headers.host}</p>
<h1 id="title">Plain app</h1>
<form id="sign-in"><input name="user" value="ada"><input type="password" name="pw" value="secret"><button type="button" id="go">Go</button></form>
<a id="link" href="/other">Other page</a>
<p id="clicks">Clicks: 0</p>
${cards}
<script>document.getElementById("go").onclick=()=>{const c=document.getElementById("clicks");c.textContent="Clicks: "+(Number(c.textContent.split(": ")[1])+1)};</script>
</body></html>`);
  })
  .listen(port, process.env.HOST ?? "127.0.0.1", () => console.log(`plain-app on ${port}`));
