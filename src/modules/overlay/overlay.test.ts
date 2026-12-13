import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type net from "node:net";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { after, before, test } from "node:test";
import { requestHeader as gatewayHeader } from "../../core/gateway/index.ts";
import { ensureNotesFolder, findNote, isUnreadable, type Note } from "../notes/index.ts";
import { requestHeader } from "./config.ts";
import { bundleReader, noteRoutes, notesPath, overlayScript, titleFrom, versionOf } from "./index.ts";

let server: http.Server;
let port: number;
const project = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "rv-overlay-")));

before(async () => {
  ensureNotesFolder(project, { trackInGit: false });
  const routes = noteRoutes({
    notesProjectDir: project,
    abbreviation: "FB",
    locate: { projectDir: project, fetchDev: () => Promise.reject(new Error("none")) },
  });
  server = http.createServer((req, res) => {
    void routes(req, res, (req.url ?? "/").split("?")[0] as string).then((handled) => {
      if (!handled) res.writeHead(404).end();
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  port = (server.address() as net.AddressInfo).port;
});

after(() => server.close());

function post(body: string, type = "application/json", method = "POST", p = notesPath) {
  return new Promise<{ status: number; body: Record<string, string> }>((resolve, reject) => {
    const req = http.request({ host: "127.0.0.1", port, path: p, method, headers: { "content-type": type } }, (res) => {
      let text = "";
      res.on("data", (c) => (text += c));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body: text ? JSON.parse(text) : {} }));
    });
    req.on("error", reject);
    req.end(body);
  });
}

const capture = {
  page: "/orders",
  device: "Windows, Chrome 150.0, 1280x720",
  mark: { kind: "box", x: 10, y: 20, width: 300, height: 120, viewport: "1280x720" },
  html: '<form><input name="user"></form>',
};
const sent = (clientId: string, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ clientId, text: "Save does nothing\nTapped it twice.", tags: ["Bug", "Bug"], capture, ...extra });

test("the page and the gateway use the same header", () => assert.equal(requestHeader, gatewayHeader));

test("a note from the page is saved in the app's folder, once", async () => {
  const r = await post(sent("abc12345-1"));
  assert.equal(r.status, 201);
  assert.equal(r.body.id, "FB-000001");
  const note = findNote(project, "FB-1") as Note;
  assert.ok(!isUnreadable(note));
  assert.equal(note.title, "Save does nothing");
  assert.equal(note.text, "Save does nothing\nTapped it twice.");
  assert.deepEqual(note.tags, ["Bug"]);
  assert.equal(note.page, "/orders");
  assert.equal(note.device, "Windows, Chrome 150.0, 1280x720");
  assert.deepEqual(note.mark, capture.mark);
  assert.equal(note.html, capture.html);

  const again = await post(sent("abc12345-1"));
  assert.deepEqual(again, { status: 200, body: { id: "FB-000001" } });
  assert.equal((await post(sent("abc12345-2"))).body.id, "FB-000002");
});

test("refuses what it can't trust", async () => {
  assert.equal((await post(sent("abc12345-3"), "text/plain")).status, 415);
  assert.equal((await post("{not json")).status, 400);
  assert.equal((await post(sent("x"))).status, 400, "client ID");
  assert.equal((await post(sent("abc12345-4", { text: "  " }))).status, 400);
  assert.equal((await post(sent("abc12345-5", { tags: ["Urgent"] }))).status, 400);
  assert.equal((await post(sent("abc12345-6", { capture: { ...capture, page: "https://elsewhere/" } }))).status, 400);
  assert.equal((await post("", "application/json", "GET")).status, 405);
  assert.equal((await post(sent("abc12345-7"), "application/json", "POST", "/__reviewist/api/other")).status, 404);
  const tooBig = await post(sent("abc12345-8", { text: "x".repeat(15 * 1024 * 1024) })).catch(() => ({ status: 413 }));
  assert.equal(tooBig.status, 413);
});

test("titles come from the first line, cut at a word", () => {
  assert.equal(titleFrom("  Short one \nmore"), "Short one");
  const long = titleFrom(`${"word ".repeat(30)}end`);
  assert.ok(long.length <= 80 && long.endsWith("word…"), long);
});

test("the script starts with the config, which can't close a script tag", () => {
  const js = overlayScript({ app: "FB", appName: "</script><b>", profile: "nextjs", holdTime: 0.4, longPress: true, offerErrors: true, devUpdate: false }, "boot();");
  assert.equal(
    js,
    `window.__reviewistConfig = {"app":"FB","appName":"\\u003c/script>\\u003cb>","profile":"nextjs","holdTime":0.4,"longPress":true,"offerErrors":true,"devUpdate":false,"bundle":"${versionOf("boot();")}"};\nboot();`,
  );
});

test("each bundle has its own version, so the page can tell a newer one is served", () => {
  assert.match(versionOf("one();"), /^[0-9a-f]{16}$/);
  assert.equal(versionOf("one();"), versionOf("one();"));
  assert.notEqual(versionOf("one();"), versionOf("two();"));
});

test("a rebuilt bundle is served on the next load, and a missing one keeps the last", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rv-bundle-"));
  const file = path.join(dir, "overlay.client.js");
  const read = bundleReader(pathToFileURL(file));
  assert.throws(read, /isn't built/);
  fs.writeFileSync(file, "one();");
  assert.equal(read(), "one();");
  fs.writeFileSync(file, "second();");
  fs.utimesSync(file, new Date(), new Date(Date.now() + 5_000));
  assert.equal(read(), "second();");
  fs.rmSync(file);
  assert.equal(read(), "second();");
});
