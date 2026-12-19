import assert from "node:assert/strict";
import { test } from "node:test";
import { openDatabase } from "../../core/db/index.ts";
import { definitions, getSetting, listSettings, parseValue, resetSetting, setSetting, SettingError } from "./index.ts";
import { validate } from "./store.ts";

test("every default fits its own definition", () => {
  for (const d of definitions) assert.equal(validate(d, d.default), d.default);
});

test("defaults apply until changed, and reset restores them", () => {
  const db = openDatabase(":memory:");
  assert.equal(getSetting(db, "marking.holdTime"), 0.4);
  setSetting(db, "marking.holdTime", 0.6);
  assert.equal(getSetting(db, "marking.holdTime"), 0.6);
  resetSetting(db, "marking.holdTime");
  assert.equal(getSetting(db, "marking.holdTime"), 0.4);
});

test("an app's own value wins over the PC's", () => {
  const db = openDatabase(":memory:");
  setSetting(db, "notes.trackInGit", true);
  setSetting(db, "notes.trackInGit", false, { appId: 7 });
  assert.equal(getSetting(db, "notes.trackInGit", 7), false);
  assert.equal(getSetting(db, "notes.trackInGit", 8), true);
  assert.equal(getSetting(db, "notes.trackInGit"), true);
});

test("rejects unknown keys, bad values and per-app use of PC-wide settings", () => {
  const db = openDatabase(":memory:");
  assert.throws(() => setSetting(db, "nope", 1), SettingError);
  assert.throws(() => setSetting(db, "marking.holdTime", 99), SettingError);
  assert.throws(() => setSetting(db, "setup.profile", "vue", { appId: 1 }), SettingError);
  assert.throws(() => setSetting(db, "marking.holdTime", 0.5, { appId: 1 }), SettingError);
});

test("parses command-line text", () => {
  assert.equal(parseValue("marking.longPress", "off"), false);
  assert.equal(parseValue("marking.holdTime", "0.5"), 0.5);
  assert.equal(parseValue("setup.profile", "react"), "react");
  assert.throws(() => parseValue("marking.holdTime", "soon"), SettingError);
});

test("a value stored outside its limits falls back to the default", () => {
  const db = openDatabase(":memory:");
  db.prepare("INSERT INTO settings (scope, key, value, updated_at) VALUES ('', 'marking.holdTime', '50', 'x')").run();
  assert.equal(getSetting(db, "marking.holdTime"), 0.4);
});

test("lists only per-app settings for an app", () => {
  const db = openDatabase(":memory:");
  const keys = listSettings(db, 1).map((s) => s.key);
  assert.deepEqual(keys, ["errors.offerSave", "setup.profile", "notes.trackInGit", "agents.default", "agents.permissionMode", "agents.waitForPlanOk", "feedback.source", "panel.lastWindow"]);
});

test("text settings take one line of limited length", () => {
  assert.equal(parseValue("agents.default", "Claude"), "Claude");
  assert.equal(parseValue("agents.default", ""), "");
  assert.throws(() => parseValue("agents.default", "x".repeat(61)), SettingError);
  const db = openDatabase(":memory:");
  assert.throws(() => setSetting(db, "agents.default", "a\nb"), SettingError);
});
