/**
 * Update: installs a release with `npm install --global`, checks that it runs, and goes back to
 * the version that was running if anything fails. Only one Update runs at a time on the PC.
 */
import fs from "node:fs";
import path from "node:path";
import { reviewistHome } from "../../core/home.ts";
import { findExecutable, runProgram } from "../../core/process.ts";
import { isCheckout } from "../../core/dev-update/index.ts";
import { packageUrl } from "./source.ts";

const installLimit = 10 * 60 * 1000;

/** The version in a Reviewist package folder. */
export function versionAt(root: string): string {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as { version?: unknown };
    return typeof pkg.version === "string" ? pkg.version : "0.0.0";
  } catch {
    return "0.0.0";
  }
}

/**
 * How Reviewist was installed. A git checkout is kept up to date with git (or dev auto-update);
 * anything else came from a release. `REVIEWIST_INSTALL` overrides it, for tests.
 */
export async function installKind(root: string): Promise<"release" | "checkout"> {
  const forced = process.env.REVIEWIST_INSTALL;
  if (forced === "release" || forced === "checkout") return forced;
  return (await isCheckout(root)) ? "checkout" : "release";
}

const lockFile = () => path.join(reviewistHome(), "update.lock");
const staleLock = installLimit + 60_000;

/** Another Update holds the lock, and it isn't stale. */
export function installing(): boolean {
  try {
    return Date.now() - fs.statSync(lockFile()).mtimeMs < staleLock;
  } catch {
    return false;
  }
}

function takeLock(): boolean {
  fs.mkdirSync(reviewistHome(), { recursive: true });
  try {
    fs.writeFileSync(lockFile(), String(process.pid), { flag: "wx" });
    return true;
  } catch {
    if (installing()) return false;
    fs.rmSync(lockFile(), { force: true });
    try {
      fs.writeFileSync(lockFile(), String(process.pid), { flag: "wx" });
      return true;
    } catch {
      return false;
    }
  }
}

/** npm, or a Node script standing in for it in tests (`REVIEWIST_NPM`). */
function npm(): { file: string; args: string[] } | undefined {
  const fake = process.env.REVIEWIST_NPM;
  if (fake) return { file: process.execPath, args: [fake] };
  const file = findExecutable("npm");
  return file ? { file, args: [] } : undefined;
}

const lastLine = (text: string) => text.trim().split(/\r?\n/).filter(Boolean).slice(-3).join(" ").slice(0, 400);

async function npmInstall(url: string): Promise<{ ok: boolean; error?: string }> {
  const cmd = npm();
  if (!cmd) return { ok: false, error: "npm wasn't found." };
  const r = await runProgram(cmd.file, [...cmd.args, "install", "--global", "--no-audit", "--no-fund", url], { timeoutMs: installLimit });
  return r.code === 0 ? { ok: true } : { ok: false, error: lastLine(r.stderr || r.stdout) || `npm stopped with code ${r.code}.` };
}

/** Whether the Reviewist now in `root` is `version` and starts. */
async function runs(root: string, version: string): Promise<boolean> {
  if (versionAt(root) !== version) return false;
  const r = await runProgram(process.execPath, [path.join(root, "dist", "app", "cli.js"), "--version"], { timeoutMs: 30_000 });
  return r.code === 0 && r.stdout.trim() === version;
}

export type InstallResult = { ok: boolean; text: string; version: string };

/**
 * Installs `version` from `url` over the Reviewist in `root`. If it fails, or the new one
 * doesn't start, installs the version that was running again.
 */
export async function installRelease(root: string, version: string, url: string): Promise<InstallResult> {
  const previous = versionAt(root);
  if (!takeLock()) return { ok: false, text: "Another Update is already running.", version: previous };
  try {
    const first = await npmInstall(url);
    if (first.ok && (await runs(root, version))) return { ok: true, text: `Updated Reviewist to ${version}.`, version };
    const why = first.error ?? `${version} was installed but didn't start.`;
    const back = await npmInstall(packageUrl(previous));
    if (back.ok && (await runs(root, previous))) return { ok: false, text: `Couldn't update to ${version}, so Reviewist is back on ${previous}. ${why}`, version: previous };
    return {
      ok: false,
      text: `Couldn't update to ${version} (${why}), nor go back to ${previous}. Install it again with: npm install --global ${packageUrl(previous)}`,
      version: versionAt(root),
    };
  } finally {
    fs.rmSync(lockFile(), { force: true });
  }
}
