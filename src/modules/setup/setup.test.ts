import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { openDatabase } from "../../core/db/index.ts";
import { createNote } from "../notes/index.ts";
import { setSetting } from "../settings/index.ts";
import { appFor, connect, detectFramework, planConnect, profileFor, profiles, SetupError, suggestAbbreviation } from "./index.ts";

function app(pkg: object, indent = 2): string {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "rv-setup-")));
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg, null, indent) + "\n");
  return dir;
}
const next = (name = "field-book") => ({ name, scripts: { dev: "next dev -p 4000", build: "next build" }, dependencies: { next: "16.4.6", react: "19.3.0" } });

test("detects Next.js, React, named others and unknown", () => {
  assert.equal(detectFramework(app(next())).profile, "nextjs");
  assert.equal(detectFramework(app({ dependencies: { react: "19" }, devDependencies: { vite: "7" } })).profile, "react");
  const vue = detectFramework(app({ dependencies: { vue: "3" }, devDependencies: { vite: "7" } }));
  assert.deepEqual([vue.profile, vue.framework, vue.supported], ["other", "Vue", false]);
  assert.equal(detectFramework(app({})).framework, "an unknown framework");
});

test("suggests a short, unique abbreviation", () => {
  assert.equal(suggestAbbreviation("field-book", new Set()), "FB");
  assert.equal(suggestAbbreviation("@acme/fieldBook", new Set()), "FB");
  assert.equal(suggestAbbreviation("reviewist", new Set()), "RE");
  assert.equal(suggestAbbreviation("field-book", new Set(["FB"])), "FB2");
});

test("connecting wraps the dev command, makes the notes folder and remembers the app", () => {
  const db = openDatabase(":memory:");
  const dir = app(next(), 4);
  const plan = planConnect(db, dir);
  assert.equal(plan.suggestedAbbreviation, "FB");
  const saved = connect(db, plan, "fb");
  assert.equal(saved.abbreviation, "FB");
  const pkg = fs.readFileSync(path.join(dir, "package.json"), "utf8");
  assert.match(pkg, /"dev": "reviewist dev -- next dev -p 4000"/);
  assert.match(pkg, /^ {4}"name"/m, "keeps four-space indent");
  assert.ok(fs.existsSync(path.join(dir, "reviewist", ".gitignore")));
  assert.equal(appFor(db, dir)?.id, saved.id);

  // Running it again changes nothing and doesn't wrap twice.
  const again = connect(db, planConnect(db, dir), "FB");
  assert.equal(again.devCommand, "next dev -p 4000");
  assert.equal(fs.readFileSync(path.join(dir, "package.json"), "utf8"), pkg);
});

test("abbreviations are unique among apps and fixed once notes exist", () => {
  const db = openDatabase(":memory:");
  const a = app(next("field-book"));
  const b = app(next("food-bank"));
  connect(db, planConnect(db, a), "FB");
  const planB = planConnect(db, b);
  assert.equal(planB.suggestedAbbreviation, "FB2");
  assert.throws(() => connect(db, planB, "FB"), SetupError);
  assert.throws(() => connect(db, planB, "f"), SetupError);

  connect(db, planConnect(db, a), "FLD");
  createNote(a, "FLD", { title: "x", tags: [], text: "" });
  const planA = planConnect(db, a);
  assert.equal(planA.abbreviationFixed, true);
  assert.throws(() => connect(db, planA, "FB"), /stays FLD/);
});

test("a project without a dev script can't be connected", () => {
  const db = openDatabase(":memory:");
  assert.throws(() => planConnect(db, app({ scripts: {} })), SetupError);
});

test("the profile setting overrides the detected one", () => {
  const db = openDatabase(":memory:");
  const saved = connect(db, planConnect(db, app(next())), "FB");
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
