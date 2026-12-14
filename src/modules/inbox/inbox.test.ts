// The inbox's access limits and actions: the app's own address sees and changes only that
// app's open notes; the full inbox answers only to its own page on this PC.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { openDatabase } from "../../core/db/index.ts";
import { type Gateway, startGateway } from "../../core/gateway/index.ts";
import { closeNote, createNote, ensureNotesFolder, findNote, isUnreadable, type Note, setStatus } from "../notes/index.ts";
import { appNoteRoutes, badgeData, type Inbox, lastNoteNumber, markedFile, samePagePath, startInbox } from "./index.ts";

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
let inbox: Inbox;
const db = openDatabase(":memory:");

before(async () => {
  fb = project("FB");
  ot = project("OT");
  const insert = db.prepare("INSERT INTO apps (name, abbreviation, project_dir, framework, dev_command, connected_at, port) VALUES (?, ?, ?, 'other', 'node x', ?, ?)");
  gw = await startGateway({
    listen: { port: 0, host: "127.0.0.1" },
    target: { port: 9 },
    overlayScript: () => "",
    routes: appNoteRoutes({ abbreviation: "FB", projectDir: fb.dir }, { db }),
  });
  insert.run("Feedback", "FB", fb.dir, new Date().toISOString(), gw.port);
  insert.run("Other", "OT", ot.dir, new Date().toISOString(), null);
  inbox = await startInbox({ db, port: 0 });
});

after(async () => {
  await gw.close();
  await inbox.close();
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

test("the full inbox answers only to its own page on this PC", async () => {
  const p = inbox.port;
  const host = { host: `localhost:${p}` };
  assert.equal((await request(p, "/api/inbox", { headers: { ...ours, host: `192.168.1.5:${p}` } })).status, 421);
  assert.equal((await request(p, "/api/inbox", { headers: { ...ours, host: `evil.example:${p}` } })).status, 421, "DNS rebinding");
  assert.equal((await request(p, "/api/inbox", { headers: host })).status, 403);
  assert.equal((await request(p, "/api/inbox", { headers: { ...ours, ...host, origin: "http://evil.example" } })).status, 403);
  const page = await request(p, "/", { headers: host });
  assert.equal(page.status, 200);
  assert.match(page.body, /<script src="\/inbox.js">/);

  const data = (await request(p, "/api/inbox", { headers: { ...ours, ...host, origin: `http://localhost:${p}` } })).json() as unknown as {
    apps: { abbreviation: string; running: boolean; showUrl?: string }[];
    notes: { id: string }[];
  };
  assert.deepEqual(data.apps.map((a) => a.abbreviation), ["FB", "OT"]);
  assert.equal(data.apps[0]?.running, true);
  assert.equal(data.apps[0]?.showUrl, `http://localhost:${gw.port}/__reviewist/show/`);
  assert.equal(data.apps[1]?.running, false);
  assert.ok(data.notes.some((n) => n.id.startsWith("OT-")), "every app's notes");
});

test("on the PC a note goes from New to Closed, and back", async () => {
  const p = inbox.port;
  const n = ot.add("Wrong total");
  const headers = { ...ours, host: `127.0.0.1:${p}` };
  const post = (what: string, body?: unknown) => request(p, `/api/notes/${n.id}/${what}`, { method: "POST", headers, body });

  for (const status of ["In progress", "Ready to check"]) {
    const r = await post("status", { status });
    assert.equal(r.status, 200, r.body);
    assert.equal(r.json().status, status);
  }
  assert.equal((await post("status", { status: "Closed" })).status, 400, "closing has its own action");
  assert.equal((await post("reply", { text: "Checked on PC." })).status, 200);
  const closed = await post("close");
  assert.equal(closed.json().archived, true);
  assert.equal(closed.json().status, "Closed");

  const open = (await request(p, "/api/inbox", { headers })).json() as unknown as { notes: { id: string }[] };
  assert.ok(!open.notes.some((x) => x.id === n.id));
  const all = (await request(p, "/api/inbox?closed=1", { headers })).json() as unknown as { notes: { id: string; status: string }[] };
  assert.equal(all.notes.find((x) => x.id === n.id)?.status, "Closed");

  const back = await post("reopen", { text: "Total still wrong." });
  assert.equal(back.json().status, "New");
  assert.equal(back.json().archived, false);
  assert.equal((await request(p, "/api/notes/OT-999", { headers })).status, 404);
  assert.equal((await request(p, "/api/notes/ZZ-1", { headers })).status, 404);
});

test("a note that can't be read is flagged and never changed", async () => {
  const p = inbox.port;
  const n = ot.add("Will break");
  const file = path.join(n.folder, "NOTE.md");
  fs.writeFileSync(file, "not front matter");
  const headers = { ...ours, host: `localhost:${p}` };
  const data = (await request(p, "/api/inbox", { headers })).json() as unknown as { notes: { id: string; problem?: string }[] };
  assert.match(data.notes.find((x) => x.id === n.id)?.problem ?? "", /front matter/);
  assert.equal((await request(p, `/api/notes/${n.id}/close`, { method: "POST", headers })).status, 409);
  assert.equal(fs.readFileSync(file, "utf8"), "not front matter");
  assert.ok(isUnreadable(findNote(ot.dir, n.id)));
});

test("Clear archive deletes only the count that was confirmed", async () => {
  const p = inbox.port;
  const headers = { ...ours, host: `localhost:${p}` };
  closeNote(ot.dir, ot.add("Old").id);
  const count = (fs.readdirSync(path.join(ot.dir, "reviewist", "archived"))).length;
  assert.equal((await request(p, "/api/apps/OT/clear-archive", { method: "POST", headers, body: { count: count + 1 } })).status, 409);
  const r = await request(p, "/api/apps/OT/clear-archive", { method: "POST", headers, body: { count } });
  assert.equal(r.json().deleted, count);
  assert.equal(fs.readdirSync(path.join(ot.dir, "reviewist", "archived")).length, 0);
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
  db.prepare("INSERT INTO apps (name, abbreviation, project_dir, framework, dev_command, connected_at) VALUES ('Git', 'GT', ?, 'other', 'x', ?)").run(repo, new Date().toISOString());
  const headers = { ...ours, host: `localhost:${inbox.port}` };
  const outdated = async () => ((await request(inbox.port, `/api/notes/${n.id}`, { headers })).json().outdated as boolean);
  assert.equal(await outdated(), false);
  fs.writeFileSync(path.join(repo, "src", "card.tsx"), "two\n");
  await new Promise((r) => setTimeout(r, 5100)); // past the short cache
  assert.equal(await outdated(), true);
  assert.equal(read(repo, n.id).status, "New", "the label never changes the status");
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
