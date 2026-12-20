// Setting up Live (decision 0037): `reviewist setup`'s last part and `reviewist live set`. Skip,
// a live address, GitHub, the app itself (.env.local written), no feedback package; the key found
// in .env.local, from `reviewist live key`, or asked for (and shown) when neither has one.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { openDatabase } from "../../core/db/index.ts";
import { getSetting } from "../settings/index.ts";
import type { App } from "../setup/index.ts";
import { feedbackMissing, feedbackUse, findReviewerKey, keyInEnv, newReviewerKey, readReviewerKey, saveReviewerKey, setUpLive, writeEnvKey } from "./index.ts";

const tmp = (prefix: string) => fs.mkdtempSync(path.join(os.tmpdir(), prefix));
process.env.REVIEWIST_HOME = tmp("rv-setup-home-");
const db = openDatabase(":memory:");
let n = 0;

/** A connected app whose folder uses the feedback package, unless told otherwise. */
function newApp(files: Record<string, string> = { "src/app/api/feedback/route.ts": 'import { feedbackHandler } from "reviewist/feedback/server";\n' }, deps: Record<string, string> = { reviewist: "^1.1.0" }): { app: App; dir: string } {
  const dir = tmp("rv-setup-app-");
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name: "a", dependencies: deps }));
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
    fs.writeFileSync(path.join(dir, f), text);
  }
  const abbreviation = `S${++n}`;
  const id = Number(db.prepare("INSERT INTO apps (name, abbreviation, project_dir, framework, dev_command, connected_at) VALUES (?, ?, ?, 'other', 'node x', ?)").run(`App ${n}`, abbreviation, dir, new Date().toISOString()).lastInsertRowid);
  return { app: { id, name: `App ${n}`, abbreviation, projectDir: dir, framework: "other", devCommand: "node x", connectedAt: "" }, dir };
}

/** Answers in order, and the lines said. */
function io(...answers: string[]) {
  const lines: string[] = [];
  const asked: string[] = [];
  return {
    lines,
    asked,
    said: () => lines.join("\n"),
    ask: async (q: string) => {
      asked.push(q);
      return answers.shift() ?? "";
    },
    say: (l: string) => void lines.push(l),
    tryIt: false,
  };
}
const source = (app: App) => getSetting(db, "feedback.source", app.id);

test("setup finds whether the app uses the feedback package, and says how to add it when not", () => {
  assert.equal(feedbackUse(newApp().dir), "uses");
  assert.equal(feedbackUse(newApp({ "node_modules/x/index.js": "reviewist/feedback/server" }).dir), "no-route");
  assert.equal(feedbackUse(newApp({}, { next: "16" }).dir), "no-package");
  assert.match(feedbackMissing("no-package"), /doesn't use Reviewist's feedback package.*npm install reviewist/);
  assert.match(feedbackMissing("no-route"), /no code imports reviewist\/feedback\/server/);
});

test("Enter skips Live and sets nothing", async () => {
  const { app, dir } = newApp();
  const t = io("");
  assert.equal(await setUpLive(db, app, dir, t), "skipped");
  assert.equal(source(app), "");
  assert.match(t.said(), /Live skipped\. Set it later with: reviewist live set/);
  // Off a terminal nothing is asked.
  assert.equal(await setUpLive(db, app, dir, { say: () => {}, tryIt: false }), "skipped");
});

test("a live address: makes the key when none is found, keeps it on the PC and prints the host line", async () => {
  const { app, dir } = newApp();
  const t = io("not an address", "https://app.example.com/api/feedback", "");
  assert.equal(await setUpLive(db, app, dir, t), "set");
  assert.equal(source(app), "https://app.example.com/api/feedback");
  const key = readReviewerKey(app.abbreviation) as string;
  assert.ok(key);
  assert.match(t.said(), /isn't|feedback route/);
  assert.ok(t.lines.includes(`  REVIEWIST_REVIEWER_KEY=${key}`), t.said());
  assert.equal(fs.existsSync(path.join(dir, ".env.local")), false, "a remote live app's key never goes in the project");
});

test("GitHub needs no key", async () => {
  const { app, dir } = newApp();
  saveReviewerKey(app.abbreviation, newReviewerKey());
  const t = io("github:acme/app");
  await setUpLive(db, app, dir, t);
  assert.equal(source(app), "github:acme/app");
  assert.equal(readReviewerKey(app.abbreviation), undefined);
  assert.doesNotMatch(t.said(), /REVIEWIST_REVIEWER_KEY/);
});

test("the app itself on this PC: the key goes to .env.local as UTF-8 without a BOM", async () => {
  const { app, dir } = newApp();
  // Windows PowerShell's `>` writes UTF-16 with a BOM; setup rewrites it as plain UTF-8.
  fs.writeFileSync(path.join(dir, ".env.local"), Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from("OTHER=1\r\n", "utf16le")]));
  const t = io("http://localhost:3000/api/feedback");
  await setUpLive(db, app, dir, t);
  const bytes = fs.readFileSync(path.join(dir, ".env.local"));
  assert.notEqual(bytes[0], 0xff);
  assert.notEqual(bytes[0], 0xef);
  const key = readReviewerKey(app.abbreviation) as string;
  assert.equal(bytes.toString("utf8"), `OTHER=1\nREVIEWIST_REVIEWER_KEY=${key}\n`);
  assert.match(t.said(), /rewritten as UTF-8/);
  assert.equal(t.asked.length, 1, "no key asked for");
  // Again: the key is found there, and the file is left as it is.
  const again = io("http://localhost:3000/api/feedback");
  await setUpLive(db, app, dir, again);
  assert.match(again.said(), new RegExp(`found in \\.env\\.local: ${key}`));
  assert.doesNotMatch(again.said(), /Wrote/);
});

test("the key is found in .env.local, or from reviewist live key, before it's asked for", async () => {
  const a = newApp();
  const inEnv = newReviewerKey();
  fs.writeFileSync(path.join(a.dir, ".env.local"), `\uFEFFexport REVIEWIST_REVIEWER_KEY="${inEnv}"\n`);
  assert.deepEqual(findReviewerKey(a.dir, a.app.abbreviation), { key: inEnv, from: ".env.local" });
  const t = io();
  await setUpLive(db, a.app, a.dir, t, { address: "https://app.example.com/api/feedback" });
  assert.equal(readReviewerKey(a.app.abbreviation), inEnv);
  assert.equal(t.asked.length, 0);

  const b = newApp();
  const made = newReviewerKey();
  saveReviewerKey(b.app.abbreviation, made);
  assert.equal(findReviewerKey(b.dir, b.app.abbreviation)?.key, made);
  const u = io();
  await setUpLive(db, b.app, b.dir, u, { address: "https://app.example.com/api/feedback" });
  assert.match(u.said(), new RegExp(`found in this PC.*${made}`));
  assert.equal(u.asked.length, 0);
});

test("asked for only when none is found, and the typed key is shown", async () => {
  const { app, dir } = newApp();
  const typed = newReviewerKey();
  const t = io(typed);
  await setUpLive(db, app, dir, t, { address: "https://app.example.com/api/feedback" });
  assert.equal(t.asked.length, 1);
  assert.match(t.asked[0] as string, /Paste the live app's key, or press Enter to make a new one/);
  assert.match(t.said(), new RegExp(`Using the key you typed: ${typed}`));
  assert.equal(readReviewerKey(app.abbreviation), typed);
  // Off a terminal, with no key anywhere, it says what to do.
  const other = newApp();
  await assert.rejects(setUpLive(db, other.app, other.dir, { say: () => {}, tryIt: false }, { address: "https://app.example.com/api/feedback" }), /No reviewer key found/);
});

test("dotenv reading and writing keep the rest of the file", () => {
  const k = newReviewerKey();
  assert.equal(keyInEnv(`A=1\nREVIEWIST_REVIEWER_KEY='${k}' # live\n`), k);
  assert.equal(keyInEnv("REVIEWIST_REVIEWER_KEY=nope"), undefined);
  const dir = tmp("rv-env-");
  fs.writeFileSync(path.join(dir, ".env.local"), "A=1\nREVIEWIST_REVIEWER_KEY=old\nB=2\n");
  writeEnvKey(dir, k);
  assert.equal(fs.readFileSync(path.join(dir, ".env.local"), "utf8"), `A=1\nREVIEWIST_REVIEWER_KEY=${k}\nB=2\n`);
});
