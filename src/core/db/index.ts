import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { reviewistHome } from "../home.ts";

export type Database = DatabaseSync;

/** `db/migrations` at the package root; the same depth from `src/` and `dist/`. */
export const migrationsDir = path.resolve(fileURLToPath(import.meta.url), "../../../../db/migrations");

/**
 * Opens Reviewist's database and brings it up to date. The database holds settings and
 * connected apps; notes live in each project's `reviewist/` folder.
 * Pass ":memory:" for a throwaway database.
 */
export function openDatabase(file: string = path.join(reviewistHome(), "reviewist.sqlite")): Database {
  if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec("PRAGMA foreign_keys = ON");
  if (file !== ":memory:") db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA busy_timeout = 5000");
  migrate(db);
  return db;
}

/** Applies every migration in `db/migrations` that hasn't run yet, in name order. */
export function migrate(db: Database, dir: string = migrationsDir): string[] {
  db.exec("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TEXT NOT NULL)");
  const done = new Set(
    (db.prepare("SELECT name FROM schema_migrations").all() as { name: string }[]).map((r) => r.name),
  );
  const pending = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql") && !done.has(f))
    .sort();
  for (const name of pending) {
    const sql = fs.readFileSync(path.join(dir, name), "utf8");
    db.exec("BEGIN");
    try {
      db.exec(sql);
      db.prepare("INSERT INTO schema_migrations (name, applied_at) VALUES (?, ?)").run(name, new Date().toISOString());
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw new Error(`Migration ${name} failed: ${(err as Error).message}`, { cause: err });
    }
  }
  return pending;
}
