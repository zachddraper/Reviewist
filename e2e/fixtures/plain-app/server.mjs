// A stand-in dev server for the full-flow tests: serves one page on the port it's given.
import http from "node:http";

const i = process.argv.indexOf("--port");
const port = Number(i === -1 ? process.env.PORT : process.argv[i + 1]);
http
  .createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(`<!doctype html><html><head><title>Plain</title></head><body><p id="from">${req.headers.host}</p></body></html>`);
  })
  .listen(port, process.env.HOST ?? "127.0.0.1", () => console.log(`plain-app on ${port}`));
