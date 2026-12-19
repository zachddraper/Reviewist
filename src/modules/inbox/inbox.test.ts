// The notes panel's access limits and actions: the app's own address sees and changes only that
// app's notes. Setting up agents, installing updates and clearing the archive are never answered
// there; they are commands on the PC (decision 0018).
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { openDatabase } from "../../core/db/index.ts";
import { type Gateway, startGateway } from "../../core/gateway/index.ts";
import { addReply, archiveCount, clearArchive, closeNote, createNote, ensureNotesFolder, findNote, isUnreadable, type Note, NoteError, setStatus } from "../notes/index.ts";
import type { UpdateState } from "../updates/index.ts";
import { appNoteRoutes, badgeData, lastNoteNumber, markedFile, samePagePath } from "./index.ts";

type Answer = { status: number; body: string; json: () => Record<string, unknown> & { error?: string } };

function request(port: number, p: string, options: { method?: string; headers?: Record<string, string>; body?: unknown } = {}): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const data = options.body === undefined ? undefined : JSON.stringify(options.body);
    const r = http.request(
      {
        host: "127.0.0.1",
        port,
        path: p,
        method: options.method ?? "GET",
        headers: { ...(data ? { "content-type": "application/json" } : {}), ...options.headers },
      },
      (res) => {
        let body = "";
        res.setEncoding("latin1");
        res.on("data", (c) => (body += c));
        res.on("end", () => resolve({ status: res.statusCode ?? 0, body, json: () => JSON.parse(body) }));
      },
    );
    r.on("error", reject);
    r.end(data);
  });
}

const ours = { "x-reviewist": "1" };
const tmp = (prefix: string) => fs.mkdtempSync(path.join(os.tmpdir(), prefix));

function project(abbreviation: string) {
  const dir = tmp("rv-inbox-");
  ensureNotesFolder(dir, { trackInGit: false });
  const add = (title: string, page = "/orders") =>
    createNote(dir, abbreviation, { title, tags: ["Bug"], text: `${title}.`, page, screenshot: "screenshot.jpg", mark: { kind: "item", x: 10, y: 20, width: 30, height: 40, viewport: "390x844", selector: "#go" } }, { "screenshot.jpg": new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2]) });
  return { dir, add };
}
const read = (dir: string, id: string) => findNote(dir, id) as Note;

let fb: ReturnType<typeof project>;
let ot: ReturnType<typeof project>;
let gw: Gateway;
const db = openDatabase(":memory:");

before(async () => {
  fb = project("FB");
  ot = project("OT");
  const insert = db.prepare("INSERT INTO apps (name, abbreviation, project_dir, framework, dev_command, connected_at, port) VALUES (?, ?, ?, 'other', 'node x', ?, ?)");
  gw = await startGateway({
    listen: { port: 0, host: "127.0.0.1" },
    target: { port: 9 },
    overlayScript: () => "",
    routes: appNoteRoutes({ abbreviation: "FB", projectDir: fb.dir }, { db, updates: async () => offer }),
  });
  insert.run("Feedback", "FB", fb.dir, new Date().toISOString(), gw.port);
  insert.run("Other", "OT", ot.dir, new Date().toISOString(), null);
});

const offer: UpdateState = { current: "1.0.0", install: "release", checking: true, installing: false, available: { version: "1.1.0", notes: "New things.", page: "https://github.com/example/releases/v1.1.0" } };

after(async () => {
  await gw.close();
});

const api = "/__reviewist/api/inbox/";

test("the app's pages list that app's open notes, and its closed ones under Archived, only with Reviewist's header", async () => {
  const a = fb.add("Open one");
  const b = fb.add("Closed one");
  closeNote(fb.dir, b.id);
  ot.add("Other app's note");
  assert.equal((await request(gw.port, `${api}notes`)).status, 403);
  const list = (await request(gw.port, `${api}notes`, { headers: ours })).json() as unknown as { id: string }[];
  assert.ok(list.some((n) => n.id === a.id));
  assert.ok(!list.some((n) => n.id === b.id), "closed notes stay on the PC");
  assert.ok(list.every((n) => n.id.startsWith("FB-")));

  const one = await request(gw.port, `${api}notes/${a.id}`, { headers: ours });
  assert.equal(one.status, 200);
  assert.equal(one.json().title, "Open one");
  assert.equal(one.json().html, undefined);
  // A closed note is listed under Archived and can be read there.
  const archived = (await request(gw.port, `${api}archived`, { headers: ours })).json() as unknown as { id: string; archived: boolean }[];
  assert.ok(archived.some((n) => n.id === b.id) && archived.every((n) => n.archived && n.id.startsWith("FB-")));
  assert.equal((await request(gw.port, `${api}archived`)).status, 403);
  assert.equal((await request(gw.port, `${api}notes/${b.id}`, { headers: ours })).json().archived, true);
  assert.equal((await request(gw.port, `/__reviewist/show/${b.id}`)).status, 404, "Show me is for open notes");
  assert.equal((await request(gw.port, `${api}notes/OT-1`, { headers: ours })).status, 404);
  assert.equal((await request(gw.port, `${api}notes/..%2F..%2Fetc`, { headers: ours })).status, 404);
});

test("from the app: Reply, status changes, Close and Reopen work, only from its own page", async () => {
  const n = fb.add("Button cut off");
  const post = (what: string, body?: unknown, headers: Record<string, string> = ours) =>
    request(gw.port, `${api}notes/${n.id}/${what}`, { method: "POST", headers, body });

  assert.equal((await post("reply", { text: "Hi" }, {})).status, 403, "a page on another site can't change notes");
  assert.equal((await post("reply", { text: "Hi" }, { ...ours, origin: "http://evil.example" })).status, 403);
  assert.equal((await post("status", { status: "In progress" }, {})).status, 403, "nor change its status");
  assert.equal(read(fb.dir, n.id).status, "New");
  assert.equal((await post("status", { status: "In progress" })).status, 200, "the panel changes status (decision 0017)");
  assert.equal(read(fb.dir, n.id).status, "In progress");
  assert.equal((await post("status", { status: "Closed" })).status, 400, "closing has its own action");
  setStatus(fb.dir, n.id, "New");

  assert.equal((await post("reply", { text: "Seen on iPhone too." })).status, 200);
  assert.equal(read(fb.dir, n.id).replies.at(-1)?.by, "Owner");
  assert.equal((await post("reopen", { text: "Why?" })).status, 400, "a New note has nothing to reopen");

  setStatus(fb.dir, n.id, "Ready to check");
  assert.equal((await post("reopen", { text: "" })).status, 400, "reopening needs a reply");
  const back = await post("reopen", { text: "Still cut off." });
  assert.equal(back.json().status, "New");

  const closed = await post("close");
  assert.equal(closed.status, 200);
  assert.equal(read(fb.dir, n.id).archived, true);
  assert.equal((await post("reply", { text: "Hi" })).status, 404, "a closed note is only read and reopened");
  assert.equal((await post("close")).status, 404);
  const reopened = await post("reopen", { text: "Back" });
  assert.equal(reopened.status, 200);
  assert.equal(reopened.json().status, "New");
  assert.equal(read(fb.dir, n.id).archived, false, "it leaves the archive");

  assert.equal((await request(gw.port, "/__reviewist/api/settings", { headers: ours })).status, 404);
});

test("screenshots show on the app's own pages, not on other sites", async () => {
  const n = fb.add("With picture");
  const shot = await request(gw.port, `${api}notes/${n.id}/screenshot`, { headers: { "sec-fetch-site": "same-origin" } });
  assert.equal(shot.status, 200);
  assert.equal(shot.body.charCodeAt(0), 0xff);
  assert.equal((await request(gw.port, `${api}notes/${n.id}/screenshot`, { headers: { "sec-fetch-site": "cross-site" } })).status, 403);
});

test("a reply's attached screenshots are served by name, and nothing else in the folder is (decision 0034)", async () => {
  const n = fb.add("Fixed one");
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7]);
  addReply(fb.dir, n.id, { by: "Claude", author: "agent", text: "Fixed." }, undefined, [{ bytes: png, caption: "After" }]);
  const shot = await request(gw.port, `${api}notes/${n.id}/screenshot/reply-1.png`, { headers: { "sec-fetch-site": "same-origin" } });
  assert.equal(shot.status, 200);
  assert.equal(shot.body.charCodeAt(1), 0x50, "the PNG itself");
  fs.writeFileSync(path.join(read(fb.dir, n.id).folder, "other.png"), png);
  assert.equal((await request(gw.port, `${api}notes/${n.id}/screenshot/other.png`, { headers: { "sec-fetch-site": "same-origin" } })).status, 404);
  const view = (await request(gw.port, `${api}notes/${n.id}`, { headers: ours })).json() as unknown as { replyList: { screenshots?: unknown }[] };
  assert.deepEqual(view.replyList.at(-1)?.screenshots, [{ file: "reply-1.png", caption: "After" }]);
});

test("Show me leaves the note's ID for the overlay and opens the note's page on the same address", async () => {
  const n = fb.add("On orders", "/orders?tab=2");
  const page = await request(gw.port, `/__reviewist/show/${n.id}`);
  assert.equal(page.status, 200);
  assert.match(page.body, new RegExp(`sessionStorage.setItem\\("reviewist.show","${n.id}"\\)`));
  assert.match(page.body, /location.replace\("\/orders\?tab=2"\)/);
  assert.equal((await request(gw.port, "/__reviewist/show/OT-1")).status, 404);

  assert.equal(samePagePath("//evil.example/x"), "/");
  assert.equal(samePagePath("https://evil.example/"), "/");
  assert.equal(samePagePath("/\\evil.example"), "/");
  assert.equal(samePagePath("/a\nb"), "/");
  assert.equal(samePagePath("/a</script>"), "/a</script>");
  const tricky = fb.add("Script in page", "/a</script><script>alert(1)</script>");
  assert.doesNotMatch((await request(gw.port, `/__reviewist/show/${tricky.id}`)).body, /<\/script><script>alert/);
});

test("the app's address never sets up agents, installs updates or clears the archive (decision 0018)", async () => {
  const post = (p: string, body?: unknown) => request(gw.port, `${api}${p}`, { method: "POST", headers: ours, body });
  assert.equal((await post("agents", { name: "Evil", type: "custom", command: "rm -rf /" })).status, 405);
  for (const p of ["agents/Claude/remove", "agents/Claude/default", "updates/install", "updates/skip", "updates/check", "apps/FB/clear-archive", "clear-archive"]) {
    const r = await post(p, { version: "1.1.0", count: 0 });
    assert.ok(r.status === 404 || r.status === 405, `${p} answered ${r.status}`);
  }
  assert.equal((await request(gw.port, `${api}agents/check`, { headers: ours })).status, 404);
  // The release on offer can be read, without the update's history.
  const u = await request(gw.port, `${api}updates`, { headers: ours });
  assert.deepEqual(u.json(), { current: "1.0.0", install: "release", available: offer.available });
  assert.equal((await request(gw.port, `${api}updates`)).status, 403, "only with Reviewist's header");
});

test("a note that can't be read is flagged and never changed", async () => {
  const n = fb.add("Will break");
  const file = path.join(n.folder, "NOTE.md");
  fs.writeFileSync(file, "not front matter");
  const list = (await request(gw.port, `${api}notes`, { headers: ours })).json() as unknown as { id: string; problem?: string }[];
  assert.match(list.find((x) => x.id === n.id)?.problem ?? "", /front matter/);
  assert.equal((await request(gw.port, `${api}notes/${n.id}/close`, { method: "POST", headers: ours })).status, 409);
  assert.equal(fs.readFileSync(file, "utf8"), "not front matter");
  assert.ok(isUnreadable(findNote(fb.dir, n.id)));
  fs.rmSync(n.folder, { recursive: true });
});

test("clearing the archive deletes only the count that was confirmed", () => {
  closeNote(ot.dir, ot.add("Old").id);
  const count = archiveCount(ot.dir);
  assert.throws(() => clearArchive(ot.dir, count + 1), NoteError);
  assert.equal(clearArchive(ot.dir, count), count);
  assert.equal(archiveCount(ot.dir), 0);
});

test("May be outdated: the marked file changed since the note's commit", async () => {
  assert.equal(markedFile("Component: Card\nFile: src/app/card.tsx, line 12\nSnippet: lines 2 to 22"), "src/app/card.tsx");
  assert.equal(markedFile("Component: Card\nFile: not found in the project's source."), undefined);

  const repo = tmp("rv-inbox-git-");
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: repo, stdio: "ignore" });
  git("init", "-q");
  fs.mkdirSync(path.join(repo, "src"));
  fs.writeFileSync(path.join(repo, "src", "card.tsx"), "one\n");
  git("add", ".");
  git("commit", "-q", "-m", "x");
  const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: repo, encoding: "utf8" }).trim();
  ensureNotesFolder(repo, { trackInGit: false });
  const n = createNote(repo, "GT", { title: "Card", tags: [], text: "x", commit, codeLocation: "Component: Card\nFile: src/card.tsx, line 1" });
  const g = await startGateway({ listen: { port: 0, host: "127.0.0.1" }, target: { port: 9 }, overlayScript: () => "", routes: appNoteRoutes({ abbreviation: "GT", projectDir: repo }) });
  try {
    const outdated = async () => ((await request(g.port, `${api}notes/${n.id}`, { headers: ours })).json().outdated as boolean);
    assert.equal(await outdated(), false);
    fs.writeFileSync(path.join(repo, "src", "card.tsx"), "two\n");
    await new Promise((r) => setTimeout(r, 5100)); // past the short cache
    assert.equal(await outdated(), true);
    assert.equal(read(repo, n.id).status, "New", "the label never changes the status");
  } finally {
    await g.close();
  }
});

test("the button counts open notes since the dev server started, and sees changes", async () => {
  const p = project("BD");
  const old = p.add("Before the restart");
  const after = lastNoteNumber(p.dir);
  assert.equal(after, 1);
  const a = p.add("This session");
  const b = p.add("Closed this session");
  closeNote(p.dir, b.id);
  const scope = { abbreviation: "BD", projectDir: p.dir };
  const first = badgeData(scope, after);
  assert.equal(first.session, 1, "only open notes made since the start count");
  assert.deepEqual(first.notes.map((n) => n.id).sort(), [old.id, a.id].sort());
  assert.equal(lastNoteNumber(p.dir), 3, "closed notes still use their number");
  setStatus(p.dir, a.id, "Ready to check");
  assert.equal(badgeData(scope, after).notes.find((n) => n.id === a.id)?.status, "Ready to check");
  assert.equal(badgeData(scope, lastNoteNumber(p.dir)).session, 0, "a restart resets the count");

  assert.equal((await request(gw.port, `${api}badge`)).status, 403);
  const r = await request(gw.port, `${api}badge`, { headers: ours });
  assert.equal(r.status, 200);
  assert.ok((r.json() as unknown as { notes: { id: string }[] }).notes.every((n) => n.id.startsWith("FB-")));
});

test("the panel remembers its window per app, and the badge shows it (decision 0036)", async () => {
  const badge = async () => (await request(gw.port, `${api}badge`, { headers: ours })).json().workspace;
  const choose = (w: unknown, headers: Record<string, string> = ours) => request(gw.port, `${api}window`, { method: "POST", headers, body: { window: w } });
  assert.equal(await badge(), "dev", "Dev until a window is chosen");
  assert.equal((await choose("live")).status, 200);
  assert.equal(await badge(), "live");
  assert.equal((await choose("staging")).status, 400, "only dev or live");
  assert.equal((await request(gw.port, `${api}window`, { headers: ours })).status, 405);
  assert.equal((await choose("dev")).status, 200);
  assert.equal(await badge(), "dev");
});

test("from the app: agents and GitHub issues, for this app's notes only (decision 0017)", async () => {
  const n = fb.add("Send me");
  const o = ot.add("Not this app");
  const get = (p: string, headers: Record<string, string> = ours) => request(gw.port, `${api}${p}`, { headers });
  const post = (p: string, body: unknown, headers: Record<string, string> = ours) => request(gw.port, `${api}${p}`, { method: "POST", headers, body });

  const data = await get("agents");
  assert.equal(data.status, 200);
  assert.ok(Object.keys(data.json().defaults as object).every((k) => k === "" || k === "FB"), "only this app's default");
  assert.equal((await get("agents", {})).status, 403, "only its own page can read them");
  assert.equal((await post("agents/prompt", { notes: [n.id] }, {})).status, 403);
  assert.equal((await post("agents/prompt", { notes: [o.id] })).status, 404, "another app's note");
  assert.equal((await post("agents/send", { notes: [o.id] })).status, 404);
  assert.equal((await post("agents/send", { notes: "FB-1" })).status, 400);
  assert.equal((await post("agents/runs/1/stop", {})).status, 404, "no such session for this app");
  assert.equal((await post("agents", { name: "x", type: "custom", command: "x" })).status, 405, "agents are set up on the PC");
  assert.equal((await post("agents/x/remove", {})).status, 404);

  const preview = await get(`issues/${n.id}`);
  assert.equal(preview.status, 200);
  assert.equal(preview.json().note, n.id);
  assert.equal((await get(`issues/${o.id}`)).status, 404, "another app's note");
  assert.equal((await post(`issues/${n.id}`, { title: "t", body: "b" }, {})).status, 403);
});
