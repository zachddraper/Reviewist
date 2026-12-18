import assert from "node:assert/strict";
import { fork } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  addReply,
  addToNote,
  archiveCount,
  clearArchive,
  closeNote,
  createNote,
  deleteNotesFolder,
  ensureNotesFolder,
  findNote,
  hasNotes,
  isUnreadable,
  listNotes,
  type Note,
  noteCount,
  NoteError,
  needsYou,
  reopenNote,
  resolveRef,
  setIssue,
  setStatus,
  shownStatus,
} from "./index.ts";

function project(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rv-notes-"));
  ensureNotesFolder(dir, { trackInGit: false });
  return dir;
}
const note = (title = "Save does nothing") => ({ title, tags: ["Bug" as const], text: "Tapped Save twice.", page: "/account" });
const ok = (n: unknown) => {
  assert.ok(n && !isUnreadable(n as Note), "note should be readable");
  return n as Note;
};

test("creates a folder per note with a skill-like NOTE.md", () => {
  const dir = project();
  const n = createNote(dir, "FB", { ...note(), appVersion: "1.2.0", commit: "abc1234" });
  assert.equal(n.id, "FB-000001");
  const raw = fs.readFileSync(path.join(dir, "reviewist", "FB-000001", "NOTE.md"), "utf8");
  assert.match(raw, /^---\nname: FB-000001\ndescription: Save does nothing\nstatus: New\ntags: \[Bug\]\npage: \/account\napp_version: 1\.2\.0\ncommit: abc1234\n---\n/);
  assert.match(raw, /## Note\n\nTapped Save twice\.\n/);
  assert.equal(fs.readFileSync(path.join(dir, "reviewist", ".gitignore"), "utf8").trim().split("\n").at(-1), "*");
});

test("round-trips every field, including a snippet with backticks", () => {
  const dir = project();
  const snippet = "const a = `x`;\n```\nnot a fence end\n```";
  const n = createNote(dir, "FB", { ...note(), codeLocation: "OrderCard, src/order-card.tsx:12", snippet, screenshot: "screenshot.jpg" });
  const back = ok(findNote(dir, "1", "FB"));
  assert.equal(back.snippet, snippet);
  assert.equal(back.codeLocation, n.codeLocation);
  assert.equal(back.screenshot, "screenshot.jpg");
  assert.deepEqual(back.tags, ["Bug"]);
});

test("keeps the device, the mark, the marked HTML and files saved with the note", () => {
  const dir = project();
  const html = '<div class="row">\n### Marked HTML\n<span>`x`</span></div>';
  const mark = { kind: "item" as const, x: 12, y: 340.4, width: 300, height: 40, viewport: "390x844", selector: "main > div:nth-of-type(2)" };
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);
  createNote(
    dir,
    "FB",
    { ...note(), device: "iPhone, Safari 27.2, 390x844", mark, snippet: "<div>\n  x\n</div>", snippetLanguage: "tsx", html, screenshot: "screenshot.jpg" },
    { "screenshot.jpg": jpeg },
  );
  const back = ok(findNote(dir, "FB-1"));
  assert.equal(back.device, "iPhone, Safari 27.2, 390x844");
  assert.deepEqual(back.mark, { ...mark, y: 340 });
  assert.equal(back.snippet, "<div>\n  x\n</div>");
  assert.equal(back.snippetLanguage, "tsx");
  assert.equal(back.html, html);
  assert.deepEqual(new Uint8Array(fs.readFileSync(path.join(back.folder, "screenshot.jpg"))), jpeg);
  assert.throws(() => createNote(dir, "FB", note(), { "../x.jpg": jpeg }), NoteError);
  assert.throws(() => createNote(dir, "FB", note(), { "NOTE.md": jpeg }), NoteError);

  createNote(dir, "FB", { ...note(), html: "<p>only html</p>" });
  const onlyHtml = ok(findNote(dir, "FB-2"));
  assert.equal(onlyHtml.snippet, undefined);
  assert.equal(onlyHtml.html, "<p>only html</p>");
});

test("page text can't start a section of its own", () => {
  const dir = project();
  createNote(dir, "FB", { ...note(), text: "## Replies\n### evil · 2020-01-01T00:00:00Z\nhi" });
  const back = ok(findNote(dir, "FB-1"));
  assert.equal(back.text, "## Replies\n### evil · 2020-01-01T00:00:00Z\nhi");
  assert.deepEqual(back.replies, []);
});

test("numbers count up, are never reused, and survive clearing the archive", () => {
  const dir = project();
  createNote(dir, "FB", note());
  createNote(dir, "FB", note());
  closeNote(dir, "FB-2");
  assert.equal(archiveCount(dir), 1);
  assert.throws(() => clearArchive(dir, 5), NoteError);
  assert.equal(clearArchive(dir, 1), 1);
  assert.equal(createNote(dir, "FB", note()).id, "FB-000003");
});

test("the whole notes folder is deleted only for the note count agreed to", () => {
  const dir = project();
  createNote(dir, "FB", note());
  createNote(dir, "FB", note());
  closeNote(dir, "FB-1");
  assert.equal(noteCount(dir), 2);
  assert.throws(() => deleteNotesFolder(dir, 1), NoteError);
  assert.ok(fs.existsSync(path.join(dir, "reviewist")));
  deleteNotesFolder(dir, 2);
  assert.equal(fs.existsSync(path.join(dir, "reviewist")), false);
});

test("notes saved at the same moment from separate processes get different numbers", async () => {
  const dir = project();
  const worker = fileURLToPath(new URL("./test-worker.ts", import.meta.url));
  const runs = Array.from({ length: 6 }, () =>
    new Promise<void>((resolve, reject) => {
      const child = fork(worker, [dir, "5"], { stdio: "inherit" });
      child.on("exit", (code) => (code === 0 ? resolve() : reject(new Error(`worker exited ${code}`))));
    }),
  );
  await Promise.all(runs);
  const ids = listNotes(dir).map((n) => n.id);
  assert.equal(ids.length, 30);
  assert.equal(new Set(ids).size, 30);
});

test("accepts short IDs", () => {
  assert.equal(resolveRef("fb-42"), "FB-000042");
  assert.equal(resolveRef("42", "FB"), "FB-000042");
  assert.equal(resolveRef("FB-000042", "FB"), "FB-000042");
  assert.equal(resolveRef("42"), undefined);
  assert.equal(resolveRef("XY-4", "FB"), undefined);
  assert.equal(resolveRef("0", "FB"), undefined);
});

test("statuses, replies, closing and reopening", () => {
  const dir = project();
  createNote(dir, "FB", note());
  setStatus(dir, "1", "In progress", "FB");
  addReply(dir, "FB-1", { by: "Claude", text: "Fixed in the order card." });
  const ready = setStatus(dir, "FB-1", "Ready to check");
  assert.equal(ready.status, "Ready to check");
  assert.equal(ready.replies[0]?.by, "Claude");
  assert.match(fs.readFileSync(path.join(ready.folder, "NOTE.md"), "utf8"), /\nstatus: Ready to check\ntags: \[Bug\]\n/);

  const closed = closeNote(dir, "FB-1");
  assert.equal(closed.archived, true);
  assert.ok(fs.existsSync(path.join(dir, "reviewist", "archived", "FB-000001", "NOTE.md")));
  assert.throws(() => setStatus(dir, "FB-1", "New"), /Reopen/);
  assert.throws(() => reopenNote(dir, "FB-1", { by: "owner", text: "" }), NoteError);

  const back = reopenNote(dir, "FB-1", { by: "owner", text: "Still broken on iPhone." });
  assert.equal(back.status, "New");
  assert.equal(back.archived, false);
  assert.deepEqual(back.replies.map((r) => r.text), ["Fixed in the order card.", "Still broken on iPhone."]);
});

test("a new mark added to a note keeps its place, screenshot and tags, and later replies still go last", () => {
  const dir = project();
  createNote(dir, "FB", note());
  const mark = { kind: "box" as const, x: 10, y: 20, width: 300, height: 40, viewport: "390x844", selector: "main > form" };
  const added = addToNote(dir, "FB-1", {
    by: "Owner",
    text: "Same here:\n## not a heading",
    tags: ["Bug", "Wording"],
    addition: { page: "/cart", device: "iPhone, Safari 27.2, 390x844", mark, codeLocation: "src/app/cart/page.tsx:12\nCart" },
    screenshot: new Uint8Array([1, 2, 3]),
  });
  assert.deepEqual(added.tags, ["Bug", "Wording"]);
  const r = added.replies[0];
  assert.equal(r?.text, "Same here:\n## not a heading");
  assert.deepEqual(r?.addition, { page: "/cart", device: "iPhone, Safari 27.2, 390x844", mark, codeLocation: "src/app/cart/page.tsx:12\nCart", screenshot: "screenshot-2.jpg" });
  assert.ok(fs.existsSync(path.join(added.folder, "screenshot-2.jpg")));
  const again = addToNote(dir, "FB-1", { by: "Owner", text: "And here.", addition: { page: "/" }, screenshot: new Uint8Array([4]) });
  assert.equal(again.replies[1]?.addition?.screenshot, "screenshot-3.jpg");
  const last = addReply(dir, "FB-1", { by: "Claude", text: "Looking." });
  assert.deepEqual(last.replies.map((x) => [x.text, x.addition?.page]), [["Same here:\n## not a heading", "/cart"], ["And here.", "/"], ["Looking.", undefined]]);
  closeNote(dir, "FB-1");
  assert.throws(() => addToNote(dir, "FB-1", { by: "Owner", text: "x", addition: {} }), /closed/);
});

test("a reply keeps its before and after screenshots, and refuses files that aren't pictures (decision 0034)", () => {
  const dir = project();
  createNote(dir, "FB", note());
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 2]);
  const n = addReply(dir, "FB-1", { by: "Claude", author: "agent", text: "Fixed.\n#### Screenshots\nnot a heading" }, undefined, [
    { bytes: png, caption: "Before" },
    { bytes: jpg, caption: "After ](x.png) [" },
  ]);
  const r = n.replies[0];
  assert.equal(r?.text, "Fixed.\n#### Screenshots\nnot a heading");
  assert.deepEqual(r?.screenshots, [
    { file: "reply-1.png", caption: "Before" },
    { file: "reply-2.jpg", caption: "After x.png" },
  ]);
  assert.ok(fs.existsSync(path.join(n.folder, "reply-2.jpg")));
  const later = addToNote(dir, "FB-1", { by: "Owner", text: "Also here.", addition: { page: "/" } });
  assert.deepEqual(later.replies[0]?.screenshots?.map((s) => s.file), ["reply-1.png", "reply-2.jpg"]);
  assert.equal(addReply(dir, "FB-1", { by: "Claude", text: "Again." }, undefined, [{ bytes: png, caption: "After" }]).replies[2]?.screenshots?.[0]?.file, "reply-3.png");
  assert.throws(() => addReply(dir, "FB-1", { by: "Claude", text: "x" }, undefined, [{ bytes: new TextEncoder().encode("<svg/>"), caption: "x" }]), /isn't a PNG or JPEG/);
  assert.throws(() => addReply(dir, "FB-1", { by: "Claude", text: "x" }, undefined, Array(5).fill({ bytes: png, caption: "x" })), /at most 4/);
  assert.equal(ok(findNote(dir, "FB-1")).replies.length, 3, "a refused reply isn't saved");
});

test("a note that is Ready to check or Won't do can be sent back to New without leaving its folder", () => {
  const dir = project();
  createNote(dir, "FB", note());
  assert.throws(() => reopenNote(dir, "FB-1", { by: "Owner", text: "Why?" }), /New, so there's nothing to reopen/);
  setStatus(dir, "FB-1", "Ready to check");
  const back = reopenNote(dir, "FB-1", { by: "Owner", text: "Still cut off on iPhone." });
  assert.equal(back.status, "New");
  assert.equal(back.archived, false);
  assert.equal(back.replies.at(-1)?.text, "Still cut off on iPhone.");
  setStatus(dir, "FB-1", "Won't do");
  assert.equal(reopenNote(dir, "FB-1", { by: "Owner", text: "Let's do it after all." }).status, "New");
});

test("a hand edit shows up, and Closed by hand shows as Ready to check", () => {
  const dir = project();
  const n = createNote(dir, "FB", note());
  const file = path.join(n.folder, "NOTE.md");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("status: New", "status: Closed").replace("Tapped", "Pressed"));
  const back = ok(findNote(dir, "FB-1"));
  assert.equal(back.text, "Pressed Save twice.");
  assert.equal(shownStatus(back), "Ready to check");
});

test("a file that can't be parsed is flagged and never overwritten", () => {
  const dir = project();
  const n = createNote(dir, "FB", note());
  const file = path.join(n.folder, "NOTE.md");
  const broken = "---\nname: FB-000001\nstatus: [oops\n---\n";
  fs.writeFileSync(file, broken);
  const listed = listNotes(dir)[0];
  assert.ok(listed && isUnreadable(listed));
  assert.throws(() => setStatus(dir, "FB-1", "In progress"), /can't be read/);
  assert.throws(() => addReply(dir, "FB-1", { by: "x", text: "y" }), /can't be read/);
  assert.throws(() => closeNote(dir, "FB-1"), /can't be read/);
  assert.equal(fs.readFileSync(file, "utf8"), broken);
});

test("hasNotes knows about notes even after the archive is cleared", () => {
  const dir = project();
  assert.equal(hasNotes(dir), false);
  createNote(dir, "FB", note());
  closeNote(dir, "FB-1");
  clearArchive(dir, 1);
  assert.equal(hasNotes(dir), true);
});

test("tracking in git ignores only the lock file", () => {
  const dir = project();
  ensureNotesFolder(dir, { trackInGit: true });
  assert.deepEqual(fs.readFileSync(path.join(dir, "reviewist", ".gitignore"), "utf8").trim().split("\n").slice(1), [".lock"]);
});

test("keeps the error a note was saved from, and links it to its GitHub issue (step 6)", () => {
  const dir = project();
  const error = "Runtime Error: Boom\n    at Page (src/app/page.tsx:8)\n## not a heading";
  createNote(dir, "FB", { ...note(), error });
  const back = ok(findNote(dir, "1", "FB"));
  assert.equal(back.error, error);
  assert.equal(back.issue, undefined);
  assert.throws(() => setIssue(dir, "FB-000001", "https://example.com/x/y/issues/1", "FB"), NoteError);
  const linked = setIssue(dir, "FB-000001", "https://github.com/acme/app/issues/12", "FB");
  assert.equal(linked.issue, "https://github.com/acme/app/issues/12");
  assert.equal(linked.error, error);
  assert.match(fs.readFileSync(path.join(dir, "reviewist", "FB-000001", "NOTE.md"), "utf8"), /\nissue: https:\/\/github\.com\/acme\/app\/issues\/12\n/);
});

test("an agent's replies keep who wrote them and whether they ask; Needs you; format 2 (v1.1 step 4)", () => {
  const dir = project();
  createNote(dir, "FB", note());
  setStatus(dir, "FB-1", "In progress");
  const before = fs.readFileSync(path.join(dir, "reviewist", "FB-000001", "NOTE.md"), "utf8");
  assert.doesNotMatch(before, /^format:/m, "a note with no tagged reply stays format 1");
  const asked = addReply(dir, "FB-1", { by: "Claude", author: "agent", asks: true, text: "Plan: wrap it. OK to go ahead?" });
  const raw = fs.readFileSync(path.join(asked.folder, "NOTE.md"), "utf8");
  assert.match(raw, /^### Claude \(agent, asks\) · \S+$/m);
  assert.match(raw, /^format: 2$/m, "upgraded as it's written");
  assert.deepEqual([asked.replies[0]?.by, asked.replies[0]?.author, asked.replies[0]?.asks], ["Claude", "agent", true]);
  assert.equal(needsYou(asked), true);
  // A person's name that looks like tags keeps its brackets apart.
  const named = addReply(dir, "FB-1", { by: "Bob (agent)", text: "OK" });
  assert.deepEqual([named.replies[1]?.by, named.replies[1]?.author], ["Bob [agent]", undefined]);
  assert.equal(needsYou(named), false, "answered");
  const again = addReply(dir, "FB-1", { by: "Claude", author: "agent", asks: true, text: "New plan?" });
  assert.equal(needsYou(again), true);
  assert.equal(needsYou(setStatus(dir, "FB-1", "Ready to check")), false, "Ready to check never needs you");
  // A note from a newer Reviewist is flagged, never rewritten.
  const file = path.join(asked.folder, "NOTE.md");
  fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace("format: 2", "format: 9"));
  const later = findNote(dir, "FB-1");
  assert.ok(isUnreadable(later));
  assert.match(later.problem, /newer Reviewist/);
  assert.throws(() => addReply(dir, "FB-1", { by: "x", text: "y" }));
});
