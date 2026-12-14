import assert from "node:assert/strict";
import http from "node:http";
import type net from "node:net";
import { after, before, test } from "node:test";
import zlib from "node:zlib";
import { type Gateway, insertionPoint, overlayTag, requestHeader, startGateway } from "./index.ts";

let dev: http.Server;
let devPort: number;
let gw: Gateway;
let pageLoads = 0;
const seen: http.IncomingHttpHeaders[] = [];

before(async () => {
  dev = http.createServer((req, res) => {
    seen.push(req.headers);
    if (req.url === "/page") {
      res.setHeader("set-cookie", ["a=1; Path=/", "b=2; Path=/"]);
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      res.end('<!doctype html><html><head><meta charset="utf-8"><script src="/app.js"></script></head><body>hi</body></html>');
    } else if (req.url === "/stream") {
      res.writeHead(200, { "content-type": "text/html" });
      res.write("<html><head><title>s</title></head><body>first");
      setTimeout(() => res.end("second</body></html>"), 300);
    } else if (req.url === "/gzip") {
      res.writeHead(200, { "content-type": "text/html", "content-encoding": "gzip" });
      res.end(zlib.gzipSync("<html><head></head><body>zipped</body></html>"));
    } else if (req.url === "/redirect") {
      res.writeHead(307, { location: "/sign-in" });
      res.end();
    } else {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ host: req.headers.host, origin: req.headers.origin ?? null }));
    }
  });
  dev.on("upgrade", (req, socket: net.Socket) => {
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nX-Origin: ${req.headers.origin}\r\n\r\n`);
    socket.on("data", (d) => socket.write(d));
  });
  await new Promise<void>((r) => dev.listen(0, "127.0.0.1", r));
  devPort = (dev.address() as net.AddressInfo).port;
  gw = await startGateway({
    listen: { port: 0, host: "127.0.0.1" },
    target: { port: devPort },
    devRequestPaths: ["/_next", "/__nextjs"],
    overlayScript: () => "window.__rv = 1;",
    onPageLoad: () => pageLoads++,
    status: () => ({ extra: "yes" }),
    routes: async (req, res, path) => {
      if (path !== "/__reviewist/api/echo") return false;
      res.writeHead(200, { "content-type": "text/plain" });
      res.end(`got ${req.method}`);
      return true;
    },
  });
});

after(async () => {
  await gw.close();
  dev.closeAllConnections();
  dev.close();
});

function get(path: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: string; firstChunkAt: number; endAt: number }>(
    (resolve, reject) => {
      const start = Date.now();
      const req = http.get({ host: "127.0.0.1", port: gw.port, path, headers }, (res) => {
        let body = "";
        let firstChunkAt = -1;
        res.setEncoding("utf8");
        res.on("data", (c) => {
          if (firstChunkAt < 0) firstChunkAt = Date.now() - start;
          body += c;
        });
        res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body, firstChunkAt, endAt: Date.now() - start }));
      });
      req.on("error", reject);
    },
  );
}
const page = { accept: "text/html,application/xhtml+xml" };

test("adds the overlay right after <head>, before the app's scripts, and keeps cookies", async () => {
  const r = await get("/page", page);
  assert.equal(r.status, 200);
  assert.ok(r.body.startsWith(`<!doctype html><html><head>${overlayTag}<meta`));
  assert.deepEqual(r.headers["set-cookie"], ["a=1; Path=/", "b=2; Path=/"]);
});

test("streamed pages keep streaming", async () => {
  const r = await get("/stream", page);
  assert.ok(r.body.includes(`<head>${overlayTag}<title>`));
  assert.ok(r.body.endsWith("second</body></html>"));
  assert.ok(r.firstChunkAt < r.endAt - 150, `first bytes at ${r.firstChunkAt} ms, end at ${r.endAt} ms`);
});

test("compressed pages are unpacked and get the overlay", async () => {
  const r = await get("/gzip", { ...page, "accept-encoding": "gzip" });
  assert.equal(r.headers["content-encoding"], undefined);
  assert.equal(r.body, `<html><head>${overlayTag}</head><body>zipped</body></html>`);
});

test("other files, redirects and the Host header pass through unchanged", async () => {
  const r = await get("/data", { host: "100.64.0.7:3000", origin: "http://100.64.0.7:3000" });
  assert.deepEqual(JSON.parse(r.body), { host: "100.64.0.7:3000", origin: "http://100.64.0.7:3000" });
  const redirect = await get("/redirect", page);
  assert.equal(redirect.status, 307);
  assert.equal(redirect.headers.location, "/sign-in");
});

test("dev requests carry the dev server's own address as Origin", async () => {
  const r = await get("/_next/webpack-hmr?x=1", { origin: "http://100.64.0.7:3000" });
  assert.equal(JSON.parse(r.body).origin, `http://localhost:${devPort}`);
  const notDev = await get("/_nextish", { origin: "http://100.64.0.7:3000" });
  assert.equal(JSON.parse(notDev.body).origin, "http://100.64.0.7:3000");
});

test("WebSocket upgrades pass through, with Origin replaced on dev requests", async () => {
  const res = await new Promise<{ origin: string; echo: string }>((resolve, reject) => {
    const req = http.request({
      host: "127.0.0.1",
      port: gw.port,
      path: "/_next/webpack-hmr",
      headers: { connection: "Upgrade", upgrade: "websocket", origin: "http://100.64.0.7:3000" },
    });
    req.on("upgrade", (up, socket) => {
      socket.once("data", (d) => {
        resolve({ origin: String(up.headers["x-origin"]), echo: d.toString() });
        socket.destroy();
      });
      socket.write("ping");
    });
    req.on("error", reject);
    req.end();
  });
  assert.deepEqual(res, { origin: `http://localhost:${devPort}`, echo: "ping" });
});

test("serves the overlay script and keeps other reserved paths from the app", async () => {
  const before = pageLoads;
  const js = await get("/__reviewist/overlay.js");
  assert.equal(js.body, "window.__rv = 1;");
  assert.equal(pageLoads, before + 1, "each load of the overlay counts as a page load");
  assert.equal((await get("/__reviewist/anything")).status, 404);
  assert.deepEqual(JSON.parse((await get("/__reviewist/status")).body), { devServer: "up", extra: "yes" });
  assert.equal(pageLoads, before + 1);
});

function send(path: string, headers: Record<string, string>) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port: gw.port, path, method: "POST", headers }, (res) => {
      let body = "";
      res.on("data", (c) => (body += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.on("error", reject);
    req.end("{}");
  });
}

test("its own routes take changes only from a page on the same address", async () => {
  const host = `127.0.0.1:${gw.port}`;
  assert.deepEqual(await send("/__reviewist/api/echo", { [requestHeader]: "1", origin: `http://${host}` }), { status: 200, body: "got POST" });
  assert.equal((await send("/__reviewist/api/echo", { [requestHeader]: "1" })).status, 200);
  assert.equal((await send("/__reviewist/api/echo", { origin: `http://${host}` })).status, 403, "without the header");
  assert.equal((await send("/__reviewist/api/echo", { [requestHeader]: "1", origin: "http://evil.example" })).status, 403);
  assert.equal((await send("/__reviewist/api/other", { [requestHeader]: "1" })).status, 404);
});

test("reads files from the dev server for source maps", async () => {
  const r = await gw.fetchDev("/data");
  assert.equal(r.status, 200);
  assert.equal(JSON.parse(r.body.toString()).host, `localhost:${devPort}`);
  await assert.rejects(gw.fetchDev("/__reviewist/status"));
  await assert.rejects(gw.fetchDev("http://elsewhere/"));
});

test("shows its own page, with the overlay, when the dev server is down", async () => {
  const lone = await startGateway({ listen: { port: 0, host: "127.0.0.1" }, target: { port: 1 }, overlayScript: () => "" });
  try {
    const port = lone.port;
    const fetchFrom = (path: string, headers: Record<string, string>) =>
      new Promise<{ status: number; body: string }>((resolve) => {
        http.get({ host: "127.0.0.1", port, path, headers }, (res) => {
          let body = "";
          res.on("data", (c) => (body += c));
          res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
        });
      });
    const html = await fetchFrom("/", page);
    assert.equal(html.status, 502);
    assert.ok(html.body.includes(overlayTag));
    assert.ok(html.body.includes("ECONNREFUSED"));
    assert.equal((await fetchFrom("/api", {})).status, 502);
    assert.equal(JSON.parse((await fetchFrom("/__reviewist/status", {})).body).devServer, "down");
  } finally {
    await lone.close();
  }
});

test("finds where the tag goes", () => {
  assert.equal(insertionPoint("<html><head lang=x>", false), 19);
  assert.equal(insertionPoint("<html><hea", false), undefined);
  assert.equal(insertionPoint("<!DOCTYPE html><body>x", true), 15);
  assert.equal(insertionPoint("plain", true), 0);
});
