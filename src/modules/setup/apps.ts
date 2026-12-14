/** Connected apps, kept in the database. */
import type { Database } from "../../core/db/index.ts";
import type { ProfileId } from "./profiles.ts";

export type App = {
  id: number;
  name: string;
  abbreviation: string;
  /** The main checkout, where the `reviewist/` folder is. */
  projectDir: string;
  framework: ProfileId;
  frameworkVersion?: string;
  /** The dev command as it was before Reviewist wrapped it. */
  devCommand: string;
  connectedAt: string;
  /** The port of the app's address the last time `reviewist dev` ran it. */
  port?: number;
};

type Row = {
  id: number;
  name: string;
  abbreviation: string;
  project_dir: string;
  framework: ProfileId;
  framework_version: string | null;
  dev_command: string;
  connected_at: string;
  port: number | null;
};

const toApp = (r: Row): App => ({
  id: r.id,
  name: r.name,
  abbreviation: r.abbreviation,
  projectDir: r.project_dir,
  framework: r.framework,
  frameworkVersion: r.framework_version ?? undefined,
  devCommand: r.dev_command,
  connectedAt: r.connected_at,
  port: r.port ?? undefined,
});

export function listApps(db: Database): App[] {
  return (db.prepare("SELECT * FROM apps ORDER BY name").all() as Row[]).map(toApp);
}

export function findAppByDir(db: Database, projectDir: string): App | undefined {
  const row = db.prepare("SELECT * FROM apps WHERE project_dir = ?").get(projectDir) as Row | undefined;
  return row && toApp(row);
}

export function findAppByAbbreviation(db: Database, abbreviation: string): App | undefined {
  const row = db.prepare("SELECT * FROM apps WHERE abbreviation = ?").get(abbreviation.toUpperCase()) as Row | undefined;
  return row && toApp(row);
}

export function saveApp(db: Database, app: Omit<App, "id" | "connectedAt">): App {
  db.prepare(
    `INSERT INTO apps (name, abbreviation, project_dir, framework, framework_version, dev_command, connected_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (project_dir) DO UPDATE SET
       name = excluded.name, abbreviation = excluded.abbreviation, framework = excluded.framework,
       framework_version = excluded.framework_version, dev_command = excluded.dev_command`,
  ).run(app.name, app.abbreviation, app.projectDir, app.framework, app.frameworkVersion ?? null, app.devCommand, new Date().toISOString());
  return findAppByDir(db, app.projectDir) as App;
}

/** Forgets an app. Its agent sessions go with it (the database cascades). */
export function deleteApp(db: Database, appId: number): void {
  db.prepare("DELETE FROM apps WHERE id = ?").run(appId);
}

/** Remembers the port of the app's address while `reviewist dev` runs it, for Show me. */
export function recordPort(db: Database, appId: number, port: number): void {
  db.prepare("UPDATE apps SET port = ? WHERE id = ?").run(port, appId);
}
