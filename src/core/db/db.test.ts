import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { migrate, openDatabase } from "./index.ts";

test("applies migrations once, in order", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rv-mig-"));
  fs.writeFileSync(path.join(dir, "0002_b.sql"), "INSERT INTO t VALUES (2);");
  fs.writeFileSync(path.join(dir, "0001_a.sql"), "CREATE TABLE t (n INTEGER);");
  const db = openDatabase(":memory:");
  assert.deepEqual(migrate(db, dir), ["0001_a.sql", "0002_b.sql"]);
  assert.deepEqual(migrate(db, dir), []);
  assert.equal((db.prepare("SELECT count(*) AS c FROM t").get() as { c: number }).c, 1);
});

test("a failed migration leaves nothing behind", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rv-mig-"));
  fs.writeFileSync(path.join(dir, "0001_bad.sql"), "CREATE TABLE u (n INTEGER); NOT SQL;");
  const db = openDatabase(":memory:");
  assert.throws(() => migrate(db, dir), /0001_bad\.sql/);
  assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name = 'u'").get(), undefined);
});

test("the real migrations create settings and apps", () => {
  const db = openDatabase(":memory:");
  const tables = (db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map((r) => r.name);
  assert.ok(tables.includes("settings"));
  assert.ok(tables.includes("apps"));
});
