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
import { appNoteRoutes, type BadgeData, forgetLiveList, forgetReviewerKey, LiveError, type LiveList, type LiveView, newReviewerKey, parseSource, readReviewerKey, saveReviewerKey } from "./index.ts";
import { sessionsIn, workspaceOfRef } from "./shared.ts";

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
let appId = 0;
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
  const id = (appId = Number(db.prepare("INSERT INTO apps (name, abbreviation, project_dir, framework, dev_command, connected_at) VALUES ('Feedback', 'FB', ?, 'other', 'node x', ?)").run(dir, new Date().toISOString()).lastInsertRowid));
  const locate = { projectDir: dir, fetchDev: () => Promise.reject(new Error("no dev server")) };
  gw = await startGateway({ listen: { port: 0, host: "127.0.0.1" }, target: { port: 9 }, overlayScript: () => "", routes: appNoteRoutes({ abbreviation: "FB", projectDir: dir }, { db, locate }) });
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

/** A note marked in the Live window, as the overlay sends it. */
const marked = (clientId: string, text: string, tags: string[] = ["Bug"]) => ({
  clientId,
  text,
  tags,
  capture: {
    page: "/orders",
    device: "Chrome 140, 1280x800",
    mark: { kind: "item", x: 10, y: 20, width: 100, height: 40, viewport: "1280x800", selector: "button.save" },
    html: '<button class="save">Save</button>',
    screenshot: "data:image/jpeg;base64,/9j/4AAQ",
  },
});

test("a note marked in Live goes to the live app as a Developer note, seen by reviewers only, once", async () => {
  const sent = await call<{ id: string }>("live/new", { method: "POST", body: marked("live-note-0001", "Save is misaligned on orders") });
  assert.equal(sent.status, 201);
  const kept = saved.get(sent.data.id) as Record<string, unknown>;
  assert.equal(kept.from, "developer");
  assert.equal(kept.kind, "bug");
  assert.equal(kept.html, '<button class="save">Save</button>', "keeps the developer detail");
  assert.equal(kept.page, "/orders");

  const again = await call<{ id: string }>("live/new", { method: "POST", body: marked("live-note-0001", "Save is misaligned on orders") });
  assert.deepEqual([again.status, again.data.id], [200, sent.data.id], "a retry sends nothing new");

  const list = await call<LiveList>("live");
  assert.ok(list.data.reports.some((r) => r.id === sent.data.id), "the list is read again after a send");
  assert.ok(!(await ann.mine()).some((r) => r.id === sent.data.id), "no app user sees it");

  const idea = await call<{ id: string }>("live/new", { method: "POST", body: marked("live-note-0002", "Make the total bigger", ["Idea"]) });
  assert.equal((saved.get(idea.data.id) as { kind: string }).kind, "change");
});

test("a Live note is checked where it enters", async () => {
  const bad = (body: unknown) => call("live/new", { method: "POST", body });
  assert.equal((await bad({ ...marked("live-note-0003", ""), text: "" })).status, 400);
  assert.equal((await bad({ ...marked("live-note-0004", "x"), capture: { page: "/" } })).status, 400, "no mark");
  assert.equal((await bad({ ...marked("live-note-0005", "x"), addTo: "FB-1" })).status, 400, "no adding to a live record");
  assert.equal((await call("live/new")).status, 405);
});

test("Archive sets Fixed and Reopen sets New on a live record", async () => {
  const id = (await call<LiveList>("live?fresh")).data.reports[0]!.id;
  const archived = await call<LiveView>(`live/${id}/archive`, { method: "POST" });
  assert.deepEqual([archived.data.status, archived.data.userStatus], ["Closed", "Fixed"]);
  const reopened = await call<LiveView>(`live/${id}/reopen`, { method: "POST" });
  assert.deepEqual([reopened.data.status, reopened.data.userStatus], ["New", "New"]);
  assert.equal((await call(`live/${id}/archive`)).status, 405);
});

test("the badge says which window the panel is on", async () => {
  assert.equal((await call<BadgeData>("badge")).data.workspace, "dev");
  setSetting(db, "panel.lastWindow", "live", { appId });
  assert.equal((await call<BadgeData>("badge")).data.workspace, "live");
  setSetting(db, "panel.lastWindow", "dev", { appId });
});

test("Sessions split by window: live records in Live, notes in Dev", () => {
  assert.equal(workspaceOfRef("live:42"), "live");
  assert.equal(workspaceOfRef("FB-3"), "dev");
  const runs = [{ id: 1, notes: ["FB-1"] }, { id: 2, notes: ["live:7", "live:8"] }, { id: 3, notes: ["FB-2", "FB-4"] }];
  assert.deepEqual(sessionsIn(runs, "dev").map((r) => r.id), [1, 3]);
  assert.deepEqual(sessionsIn(runs, "live").map((r) => r.id), [2]);
});

test("a live record's session can be read from this app's pages, and another app's can't", async () => {
  const insert = (app: number, notes: string[]) =>
    Number(
      db
        .prepare("INSERT INTO agent_runs (app_id, agent_name, agent_type, notes, run_dir, state, started_at) VALUES (?, 'Claude', 'claude-code', ?, ?, 'finished', ?)")
        .run(app, JSON.stringify(notes), tmp("rv-run-"), new Date().toISOString()).lastInsertRowid,
    );
  const other = Number(db.prepare("INSERT INTO apps (name, abbreviation, project_dir, framework, dev_command, connected_at) VALUES ('Other', 'OT', ?, 'other', 'node x', ?)").run(tmp("rv-other-"), new Date().toISOString()).lastInsertRowid);
  assert.equal((await call(`agents/runs/${insert(appId, ["live:1"])}/log`)).status, 200);
  assert.equal((await call(`agents/runs/${insert(other, ["live:1"])}/log`)).status, 404);
});

/** GitHub's issues API, in memory: a repository nobody can see (so it counts as public). */
function fakeGithub() {
  const issues: Record<string, unknown>[] = [];
  return {
    issues,
    fetch: (async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(input));
      const method = init?.method ?? "GET";
      const ok = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
      if (url.pathname === "/repos/owner/app") return ok({ message: "Not Found" }, 404);
      if (url.pathname === "/repos/owner/app/issues" && method === "POST") {
        const body = JSON.parse(String(init?.body)) as { labels: string[] };
        const issue = { number: issues.length + 1, ...body, labels: body.labels.map((name) => ({ name })), state: "open", comments: 0, created_at: "2026-12-19T10:00:00Z", author_association: "OWNER", user: { login: "dev", type: "User" } };
        issues.push(issue);
        return ok(issue, 201);
      }
      if (url.pathname === "/repos/owner/app/issues") return ok(url.searchParams.get("page") === "1" ? [...issues].reverse() : []);
      return ok({ message: "Not Found" }, 404);
    }) as typeof fetch,
  };
}

test("with GitHub issues, a Live note becomes an issue without the agent label or code detail on a public repository", async (t) => {
  const gh = fakeGithub();
  const realFetch = globalThis.fetch;
  globalThis.fetch = ((input: string | URL | Request, init?: RequestInit) =>
    String(input).startsWith("https://api.github.com/") ? gh.fetch(input, init) : realFetch(input, init)) as typeof fetch;
  process.env.REVIEWIST_GH = path.resolve("e2e/fixtures/fake-gh.mjs");
  t.after(() => {
    globalThis.fetch = realFetch;
    delete process.env.REVIEWIST_GH;
  });
  const dir = tmp("rv-live-gh-");
  ensureNotesFolder(dir, { trackInGit: false });
  const id = Number(db.prepare("INSERT INTO apps (name, abbreviation, project_dir, framework, dev_command, connected_at) VALUES ('Hub', 'GH', ?, 'other', 'node x', ?)").run(dir, new Date().toISOString()).lastInsertRowid);
  setSetting(db, "feedback.source", "github:owner/app", { appId: id });
  const ghGw = await startGateway({
    listen: { port: 0, host: "127.0.0.1" },
    target: { port: 9 },
    overlayScript: () => "",
    routes: appNoteRoutes({ abbreviation: "GH", projectDir: dir }, { db, locate: { projectDir: dir, fetchDev: () => Promise.reject(new Error("none")) } }),
  });
  t.after(() => ghGw.close());
  const post = (p: string, body: unknown) => realFetch(`http://127.0.0.1:${ghGw.port}${api}${p}`, { method: "POST", headers: ours, body: JSON.stringify(body) });

  const r = await post("live/new", marked("live-note-gh01", "Header overlaps on phones"));
  assert.equal(r.status, 201);
  const issue = gh.issues[0] as { labels: { name: string }[]; body: string };
  assert.deepEqual(issue.labels.map((l) => l.name), ["feedback", "bug"], "never the reviewist label");
  assert.doesNotMatch(issue.body, /class="save"/, "no marked HTML on a public repository");
  const list = (await (await realFetch(`http://127.0.0.1:${ghGw.port}${api}live`, { headers: ours })).json()) as LiveList;
  assert.equal(list.reports[0]?.title, "Header overlaps on phones");
});
