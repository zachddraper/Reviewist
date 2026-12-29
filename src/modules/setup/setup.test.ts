import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { openDatabase } from "../../core/db/index.ts";
import { createNote } from "../notes/index.ts";
import { getSetting, setSetting } from "../settings/index.ts";
import { appFor, connect, detectFramework, disconnect, planConnect, profileFor, profiles, refreshFrameworks, SetupError, suggestAbbreviation } from "./index.ts";

function app(pkg: object, indent = 2): string {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "rv-setup-")));
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg, null, indent) + "\n");
  return dir;
}
const next = (name = "paper-boat") => ({ name, scripts: { dev: "next dev -p 4000", build: "next build" }, dependencies: { next: "16.4.6", react: "19.3.0" } });

test("detects Next.js, React, named others and unknown", () => {
  assert.equal(detectFramework(app(next())).profile, "nextjs");
  assert.equal(detectFramework(app({ dependencies: { react: "19" }, devDependencies: { vite: "7" } })).profile, "react");
  const vue = detectFramework(app({ dependencies: { vue: "3" }, devDependencies: { vite: "7" } }));
  assert.deepEqual([vue.profile, vue.framework, vue.supported], ["other", "Vue", false]);
  assert.equal(detectFramework(app({})).framework, "an unknown framework");
});

test("suggests a short, unique abbreviation", () => {
  assert.equal(suggestAbbreviation("paper-boat", new Set()), "PB");
  assert.equal(suggestAbbreviation("@acme/paperBoat", new Set()), "PB");
  assert.equal(suggestAbbreviation("reviewist", new Set()), "RE");
  assert.equal(suggestAbbreviation("paper-boat", new Set(["PB"])), "PB2");
});

test("connecting wraps the dev command, makes the notes folder and remembers the app", () => {
  const db = openDatabase(":memory:");
  const dir = app(next(), 4);
  const plan = planConnect(db, dir);
  assert.equal(plan.suggestedAbbreviation, "PB");
  const saved = connect(db, plan, "pb");
  assert.equal(saved.abbreviation, "PB");
  const pkg = fs.readFileSync(path.join(dir, "package.json"), "utf8");
  assert.match(pkg, /"dev": "reviewist dev -- next dev -p 4000"/);
  assert.match(pkg, /^ {4}"name"/m, "keeps four-space indent");
  assert.ok(fs.existsSync(path.join(dir, "reviewist", ".gitignore")));
  assert.equal(appFor(db, dir)?.id, saved.id);

  // Running it again changes nothing and doesn't wrap twice.
  const again = connect(db, planConnect(db, dir), "PB");
  assert.equal(again.devCommand, "next dev -p 4000");
  assert.equal(fs.readFileSync(path.join(dir, "package.json"), "utf8"), pkg);
});

test("abbreviations are unique among apps and fixed once notes exist", () => {
  const db = openDatabase(":memory:");
  const a = app(next("paper-boat"));
  const b = app(next("pine-bark"));
  connect(db, planConnect(db, a), "PB");
  const planB = planConnect(db, b);
  assert.equal(planB.suggestedAbbreviation, "PB2");
  assert.throws(() => connect(db, planB, "PB"), SetupError);
  assert.throws(() => connect(db, planB, "f"), SetupError);

  connect(db, planConnect(db, a), "FLD");
  createNote(a, "FLD", { title: "x", tags: [], text: "" });
  const planA = planConnect(db, a);
  assert.equal(planA.abbreviationFixed, true);
  assert.throws(() => connect(db, planA, "PB"), /stays FLD/);
});

test("a project without a dev script can't be connected", () => {
  const db = openDatabase(":memory:");
  assert.throws(() => planConnect(db, app({ scripts: {} })), SetupError);
});

test("the profile setting overrides the detected one", () => {
  const db = openDatabase(":memory:");
  const saved = connect(db, planConnect(db, app(next())), "PB");
  assert.equal(profileFor(db, saved).id, "nextjs");
  setSetting(db, "setup.profile", "other", { appId: saved.id });
  assert.equal(profileFor(db, saved).id, "other");
});

test("profiles move the dev server to another port on this PC only", () => {
  const n = profiles.nextjs;
  assert.equal(n.portInCommand("next dev -p 4000"), 4000);
  assert.equal(n.portInCommand("next dev --port=4001 --turbopack"), 4001);
  assert.equal(n.portInCommand("next dev"), undefined);
  assert.equal(n.launchOn("next dev -p 4000 -H 0.0.0.0 --turbopack", 5123).command, "next dev --turbopack --port 5123 --hostname 127.0.0.1");
  const o = profiles.other;
  assert.equal(o.launchOn("vite --port 5173", 6000).command, "vite --port 6000");
  assert.deepEqual(o.launchOn("node server.js", 6000), { command: "node server.js", env: { PORT: "6000", HOST: "127.0.0.1" } });
});

test("profiles read the host a command listens on", () => {
  assert.equal(profiles.nextjs.hostInCommand("next dev -H 0.0.0.0"), "0.0.0.0");
  assert.equal(profiles.other.hostInCommand("vite --host=192.168.1.5"), "192.168.1.5");
  assert.equal(profiles.other.hostInCommand("vite"), undefined);
});

test("after an update, an app whose framework is now supported switches profile, unless one was chosen", () => {
  const db = openDatabase(":memory:");
  const dir = app({ name: "later", scripts: { dev: "vite" }, dependencies: { vue: "3" } });
  const chosen = app({ name: "kept", scripts: { dev: "vite" }, dependencies: { vue: "3" } });
  const a = connect(db, planConnect(db, dir), "LA");
  const b = connect(db, planConnect(db, chosen), "KE");
  setSetting(db, "setup.profile", "other", { appId: b.id });
  assert.deepEqual(refreshFrameworks(db), [], "nothing new is supported yet");
  // A newer Reviewist would detect it; here the app moves to React, which it detects today.
  for (const d of [dir, chosen]) fs.writeFileSync(path.join(d, "package.json"), JSON.stringify({ scripts: { dev: "vite" }, dependencies: { react: "19" } }));
  assert.deepEqual(refreshFrameworks(db), [{ name: "later", label: "React" }]);
  assert.equal(profileFor(db, appFor(db, dir) ?? a).id, "react");
  assert.equal(profileFor(db, appFor(db, chosen) ?? b).id, "other");
});

test("disconnecting puts the dev command back and forgets the app and its settings, but not its notes", () => {
  const db = openDatabase(":memory:");
  const dir = app(next(), 4);
  const before = fs.readFileSync(path.join(dir, "package.json"), "utf8");
  const saved = connect(db, planConnect(db, dir), "PB");
  setSetting(db, "notes.trackInGit", true, { appId: saved.id });
  createNote(dir, "PB", { title: "x", tags: [], text: "" });
  assert.equal(disconnect(db, saved, [dir]), dir);
  assert.equal(fs.readFileSync(path.join(dir, "package.json"), "utf8"), before);
  assert.equal(appFor(db, dir), undefined);
  assert.equal(getSetting(db, "notes.trackInGit", saved.id), false);
  assert.ok(fs.existsSync(path.join(dir, "reviewist")));
  // Running it again finds nothing to change.
  const again = connect(db, planConnect(db, dir), "PB");
  fs.writeFileSync(path.join(dir, "package.json"), before);
  assert.equal(disconnect(db, again, [dir]), undefined);
});
