/**
 * `reviewist connect`: one command connects a project. It wraps the dev command in
 * package.json, creates the `reviewist/` folder and remembers the app. The app's own
 * pages are not touched.
 */
import fs from "node:fs";
import path from "node:path";
import type { Database } from "../../core/db/index.ts";
import { mainCheckout } from "../../core/git.ts";
import { ensureNotesFolder, hasNotes } from "../notes/index.ts";
import { clearAppSettings, getSetting } from "../settings/index.ts";
import { checkAbbreviation, suggestAbbreviation } from "./abbreviation.ts";
import { type App, deleteApp, findAppByAbbreviation, findAppByDir, listApps, saveApp } from "./apps.ts";
import { type Detected, detectFramework, readPackageJson } from "./detect.ts";
import { profiles } from "./profiles.ts";

export class SetupError extends Error {}

/** The script Reviewist wraps, and the prefix it adds. */
export const devScript = "dev";
const wrapPrefix = "reviewist dev -- ";

export function isWrapped(command: string): boolean {
  return command.trimStart().startsWith(wrapPrefix);
}

export function unwrap(command: string): string {
  return isWrapped(command) ? command.trimStart().slice(wrapPrefix.length) : command;
}

export type ConnectPlan = {
  /** Folder holding the package.json that gets the new dev command. */
  packageDir: string;
  /** Main checkout, where notes live. */
  projectDir: string;
  name: string;
  detected: Detected;
  devCommand: string;
  suggestedAbbreviation: string;
  existing?: App;
  /** The abbreviation can't change any more, because notes exist. */
  abbreviationFixed: boolean;
};

/** Works out what connecting `dir` would do, without changing anything. */
export function planConnect(db: Database, dir: string): ConnectPlan {
  const packageDir = path.resolve(dir);
  const pkg = readPackageJson(packageDir);
  const current = pkg.scripts?.[devScript];
  if (!current) throw new SetupError(`package.json has no "${devScript}" script to start the dev server.`);
  const projectDir = mainCheckout(packageDir);
  const existing = findAppByDir(db, projectDir);
  const name = (pkg.name ?? path.basename(projectDir)).replace(/^@[^/]+\//, "");
  const taken = new Set(listApps(db).filter((a) => a.projectDir !== projectDir).map((a) => a.abbreviation));
  return {
    packageDir,
    projectDir,
    name,
    detected: detectFramework(packageDir, pkg),
    devCommand: unwrap(current),
    suggestedAbbreviation: existing?.abbreviation ?? suggestAbbreviation(name, taken),
    existing,
    abbreviationFixed: existing !== undefined && hasNotes(projectDir),
  };
}

/** Rewrites only the dev script, keeping the file's indentation and line ending. */
function writeDevScript(packageDir: string, command: string): void {
  const file = path.join(packageDir, "package.json");
  const raw = fs.readFileSync(file, "utf8");
  const pkg = JSON.parse(raw) as { scripts?: Record<string, string> };
  if (!pkg.scripts) throw new SetupError("package.json has no scripts.");
  if (pkg.scripts[devScript] === command) return;
  pkg.scripts[devScript] = command;
  const indent = /^[ \t]+(?=")/m.exec(raw)?.[0] ?? "  ";
  const eol = raw.includes("\r\n") ? "\r\n" : "\n";
  const out = JSON.stringify(pkg, null, indent).replace(/\n/g, eol) + (raw.endsWith("\n") ? eol : "");
  fs.writeFileSync(file, out);
}

/** Connects (or reconnects) the project. Safe to run again. */
export function connect(db: Database, plan: ConnectPlan, abbreviation: string): App {
  const abbr = abbreviation.trim().toUpperCase();
  const problem = checkAbbreviation(abbr);
  if (problem) throw new SetupError(problem);
  if (plan.abbreviationFixed && abbr !== plan.existing?.abbreviation)
    throw new SetupError(`This app already has notes, so its abbreviation stays ${plan.existing?.abbreviation}.`);
  const other = findAppByAbbreviation(db, abbr);
  if (other && other.projectDir !== plan.projectDir) throw new SetupError(`${abbr} is already used by ${other.name}.`);

  const app = saveApp(db, {
    name: plan.name,
    abbreviation: abbr,
    projectDir: plan.projectDir,
    framework: plan.detected.profile,
    frameworkVersion: plan.detected.version,
    devCommand: plan.devCommand,
  });
  ensureNotesFolder(plan.projectDir, { trackInGit: getSetting(db, "notes.trackInGit", app.id) === true });
  writeDevScript(plan.packageDir, wrapPrefix + plan.devCommand);
  return app;
}

/**
 * `reviewist disconnect`: undoes connect. The dev script goes back to the app's own command in
 * the first of `packageDirs` whose package.json Reviewist wrapped (then the project folder),
 * and the app and its settings are forgotten. The `reviewist/` folder isn't touched here.
 * Returns the folder whose package.json was restored, if any.
 */
export function disconnect(db: Database, app: App, packageDirs: string[] = []): string | undefined {
  let restored: string | undefined;
  for (const dir of new Set([...packageDirs, app.projectDir].map((d) => path.resolve(d)))) {
    let current: string | undefined;
    try {
      current = readPackageJson(dir).scripts?.[devScript];
    } catch {
      continue;
    }
    if (!current || !isWrapped(current)) continue;
    writeDevScript(dir, unwrap(current));
    restored = dir;
    break;
  }
  clearAppSettings(db, app.id);
  deleteApp(db, app.id);
  return restored;
}

/**
 * After an update: apps connected with a framework Reviewist had no profile for switch to the
 * profile it has now. Apps whose `setup.profile` was chosen by hand keep it. Returns the apps
 * that changed, with their new profile's label.
 */
export function refreshFrameworks(db: Database): { name: string; label: string }[] {
  const changed: { name: string; label: string }[] = [];
  for (const app of listApps(db)) {
    if (app.framework !== "other" || getSetting(db, "setup.profile", app.id) !== "auto") continue;
    let detected: Detected;
    try {
      detected = detectFramework(app.projectDir);
    } catch {
      continue;
    }
    if (!detected.supported || detected.profile === "other") continue;
    saveApp(db, { ...app, framework: detected.profile, frameworkVersion: detected.version });
    changed.push({ name: app.name, label: profiles[detected.profile].label });
  }
  return changed;
}

/** The connected app for a folder, its worktrees and subfolders included. */
export function appFor(db: Database, dir: string): App | undefined {
  return findAppByDir(db, mainCheckout(dir));
}
