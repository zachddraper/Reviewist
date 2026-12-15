// The Live tab's server part (v1.1 step 5): reading a live app's reports through its feedback
// route with the reviewer key kept on the PC, replying public or internal, and status. A user
// sees public replies only; an internal reply never reaches them.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { openDatabase } from "../../core/db/index.ts";
import { type Gateway, startGateway } from "../../core/gateway/index.ts";
import { feedbackApi, feedbackHandler, type FeedbackApi, type FeedbackStore } from "../feedback/index.ts";
import { ensureNotesFolder } from "../notes/index.ts";
import { setSetting } from "../settings/index.ts";
import { appNoteRoutes, forgetLiveList, forgetReviewerKey, LiveError, type LiveList, type LiveView, newReviewerKey, parseSource, readReviewerKey, saveReviewerKey } from "./index.ts";

const tmp = (prefix: string) => fs.mkdtempSync(path.join(os.tmpdir(), prefix));
process.env.REVIEWIST_HOME = tmp("rv-live-home-");

const key = newReviewerKey();
/** The live app's own database, as a developer's store would keep reports. */
const saved = new Map<string, Record<string, unknown>>();
const store: FeedbackStore = {
  async create(report) {
    const id = String(saved.size + 1);
    saved.set(id, JSON.parse(JSON.stringify({ ...report, id })));
    return id;
  },
  async list(q) {
    return [...saved.values()].filter((r) => q.userId === undefined || (r.user as { id: string }).id === q.userId);
  },
  async get(id) {
    return saved.get(id);
  },
  async reply(id, reply) {
    (saved.get(id)?.replies as unknown[]).push(reply);
  },
  async setStatus(id, status) {
    (saved.get(id) as { status: string }).status = status;
  },
};
const db = openDatabase(":memory:");
let live: http.Server;
let livePort = 0;
let gw: Gateway;
let ann: FeedbackApi;
const ours = { "x-reviewist": "1", "content-type": "application/json" };
const api = "/__reviewist/api/inbox/";

/** The live app: the package's route with the reviewer key, and Ann signed in by a header. */
before(async () => {
  const handle = feedbackHandler({ store, reviewerKey: key, identify: (r) => (r.headers.get("x-user") === "ann" ? { id: "u-ann", name: "Ann" } : null), onError: () => {} });
  live = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const body = Buffer.concat(chunks);
    const r = await handle(new Request(`http://127.0.0.1:${livePort}${req.url}`, { method: req.method, headers: req.headers as Record<string, string>, ...(body.length ? { body } : {}) }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
  });
  await new Promise<void>((ok) => live.listen(0, "127.0.0.1", ok));
  livePort = (live.address() as { port: number }).port;
  const endpoint = `http://127.0.0.1:${livePort}/api/feedback`;
  ann = feedbackApi({ endpoint, headers: { "x-user": "ann" } });

  const dir = tmp("rv-live-app-");
  ensureNotesFolder(dir, { trackInGit: false });
  const id = Number(db.prepare("INSERT INTO apps (name, abbreviation, project_dir, framework, dev_command, connected_at) VALUES ('Feedback', 'FB', ?, 'other', 'node x', ?)").run(dir, new Date().toISOString()).lastInsertRowid);
  gw = await startGateway({ listen: { port: 0, host: "127.0.0.1" }, target: { port: 9 }, overlayScript: () => "", routes: appNoteRoutes({ abbreviation: "FB", projectDir: dir }, { db }) });
  setSetting(db, "feedback.source", endpoint, { appId: id });
});

after(async () => {
  await gw.close();
  await new Promise((ok) => live.close(ok));
});

async function call<T>(p: string, init: { method?: string; body?: unknown } = {}): Promise<{ status: number; data: T }> {
  const r = await fetch(`http://127.0.0.1:${gw.port}${api}${p}`, { method: init.method ?? "GET", headers: ours, ...(init.body ? { body: JSON.stringify(init.body) } : {}) });
  return { status: r.status, data: (await r.json()) as T };
}

test("feedback.source takes a route over https, http only on this PC, or a GitHub repository", () => {
  assert.equal(parseSource(""), undefined);
  assert.deepEqual(parseSource("github:acme/app"), { kind: "github", repo: "acme/app" });
  assert.deepEqual(parseSource("https://app.example.com/api/feedback"), { kind: "route", url: "https://app.example.com/api/feedback" });
  assert.equal(parseSource("http://localhost:3000/api/feedback")?.kind, "route");
  assert.throws(() => parseSource("http://app.example.com/api/feedback"), LiveError, "never in the clear");
  assert.throws(() => parseSource("https://me:pw@app.example.com/api/feedback"), LiveError);
  assert.throws(() => parseSource("ftp://x"), LiveError);
  assert.throws(() => parseSource("not an address"), LiveError);
});

test("the reviewer key is kept in Reviewist's home, readable by this user only, and can be forgotten", () => {
  assert.match(key, /^rvk_[A-Za-z0-9_-]{43}$/);
  assert.throws(() => saveReviewerKey("OT", "nope"), LiveError);
  saveReviewerKey("OT", newReviewerKey());
  const file = path.join(process.env.REVIEWIST_HOME as string, "live-keys", "OT.key");
  if (process.platform !== "win32") assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.ok(readReviewerKey("OT"));
  assert.equal(forgetReviewerKey("OT"), true);
  assert.equal(readReviewerKey("OT"), undefined);
});

test("without the key the Live tab says what to do; with it, it lists every user's reports", async () => {
  await ann.send({ kind: "bug", text: "The save button does nothing\nOn the orders page", capture: { page: "/orders", device: "iPhone, Safari 27.2, 390x844", screenshot: "data:image/jpeg;base64,/9j/4AAQ" } });
  let r = await call<LiveList>("live");
  assert.match(r.data.error ?? "", /no reviewer key/);
  saveReviewerKey("FB", "rvk_" + "x".repeat(43));
  forgetLiveList("FB");
  r = await call<LiveList>("live");
  assert.match(r.data.error ?? "", /didn't take the reviewer key/, "a wrong key");
  saveReviewerKey("FB", key);
  forgetLiveList("FB");
  r = await call<LiveList>("live");
  assert.equal(r.data.error, undefined);
  assert.equal(r.data.source?.label, `127.0.0.1:${livePort}`);
  assert.equal(r.data.reports.length, 1);
  assert.deepEqual({ title: r.data.reports[0]?.title, user: r.data.reports[0]?.user, status: r.data.reports[0]?.status }, { title: "The save button does nothing", user: "Ann", status: "New" });
});

test("a public reply reaches the user's inbox; an internal one never does", async () => {
  const id = (await call<LiveList>("live?fresh")).data.reports[0]!.id;
  const pub = await call<LiveView>(`live/${id}/reply`, { method: "POST", body: { text: "Thanks, looking at it.", visibility: "public" } });
  assert.equal(pub.status, 200);
  const internal = await call<LiveView>(`live/${id}/reply`, { method: "POST", body: { text: "Probably the save handler.", visibility: "internal" } });
  assert.deepEqual(internal.data.replyList.map((x) => [x.visibility, x.author]), [["public", "developer"], ["internal", "developer"]]);
  assert.equal((await call(`live/${id}/reply`, { method: "POST", body: { text: "Which?" } })).status, 400, "says which");

  const seen = (await ann.mine())[0]!;
  assert.deepEqual(seen.replies.map((x) => x.text), ["Thanks, looking at it."]);

  const st = await call<LiveView>(`live/${id}/status`, { method: "POST", body: { status: "In progress" } });
  assert.equal(st.data.userStatus, "Being looked at");
  assert.equal((await ann.mine())[0]?.status, "Being looked at");
  assert.equal((await call(`live/${id}/status`, { method: "POST", body: { status: "Gone" } })).status, 400);
});

test("a report's screenshot is served from here, and a missing report reads as missing", async () => {
  const id = (await call<LiveList>("live?fresh")).data.reports[0]!.id;
  const view = await call<LiveView>(`live/${id}`);
  assert.equal(view.data.screenshot, true);
  const shot = await fetch(`http://127.0.0.1:${gw.port}${api}live/${id}/screenshot`, { headers: ours });
  assert.equal(shot.headers.get("content-type"), "image/jpeg");
  assert.deepEqual([...new Uint8Array(await shot.arrayBuffer())].slice(0, 3), [0xff, 0xd8, 0xff]);
  assert.equal((await call(`live/999`)).status, 404);
  assert.equal((await call(`live/..%2Fx`)).status, 404);
});

test("only a page on this address can read the Live tab", async () => {
  const r = await fetch(`http://127.0.0.1:${gw.port}${api}live`);
  assert.equal(r.status, 403);
});
