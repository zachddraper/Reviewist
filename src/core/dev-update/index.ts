/**
 * Dev only (decision 0006): keeps the Reviewist checkout that `reviewist dev` runs from up to
 * date with its branch. A check fetches the branch, moves forward to any new commits, installs
 * if the dependencies changed, and builds. It never discards anything: uncommitted changes or a
 * rewritten branch stop it with a message.
 */
import { execFile, spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

export type UpdateStatus = {
  /** What the last check found, or that one is running. */
  state: "idle" | "checking" | "updating" | "stopped";
  /** Why it stopped, in words for the owner. */
  message?: string;
  /**
   * The parts `reviewist dev` itself keeps running changed since it started (see
   * `supervisorFiles`), so it needs a restart by hand. Other server-side changes restart
   * Reviewist's own server by themselves (decision 0013).
   */
  restart: boolean;
};

/** Runs a command line through the system shell, as npm scripts do. */
export type Runner = (command: string, cwd: string) => Promise<{ ok: boolean; output: string }>;

export type DevUpdaterOptions = {
  /** The Reviewist checkout. */
  root: string;
  log?: (text: string) => void;
  /** Runs `npm install` and `npm run build`. Tests replace it. */
  run?: Runner;
  /** `supervisorStamp` when `reviewist dev` started; by default, when the updater was made. */
  supervisorStarted?: string;
};

export type DevUpdater = {
  /** Starts a check unless one is running; resolves when it's done. Never throws. */
  check(): Promise<void>;
  status(): UpdateStatus;
  /** Server-side parts other than the supervisor's changed since the updater was made. */
  serverChanged(): boolean;
};

/** How long a lock left by a check that never finished is respected. */
const staleLock = 15 * 60 * 1000;

/** How long `npm install` or `npm run build` may take before the update gives up on it. */
const commandLimit = 10 * 60 * 1000;

const shellRunner: Runner = (command, cwd) =>
  new Promise((resolve) => {
    const child = spawn(command, { cwd, shell: true, stdio: ["ignore", "pipe", "pipe"]});
    let output = "";
    let done = false;
    const finish = (ok: boolean, extra = "") => {
      if (done) return;
      done = true;
      clearTimeout(limit);
      resolve({ ok, output: output + extra });
    };
    const keep = (c: Buffer) => (output = (output + c.toString("utf8")).slice(-8000));
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    child.on("error", (err) => finish(false, err.message));
    // On exit, not only on close: a process the command started can keep its output open after
    // it's done (seen on Windows), which would leave the update waiting for ever.
    child.on("exit", (code) => setTimeout(() => finish(code === 0), 200));
    child.on("close", (code) => finish(code === 0));
    const limit = setTimeout(() => {
      child.kill();
      finish(false, `\n${command} took more than ${commandLimit / 60_000} minutes and was stopped.`);
    }, commandLimit);
  });

function git(cwd: string, args: string[]): Promise<{ ok: boolean; out: string; err: string }> {
  return new Promise((resolve) => {
    execFile("git", args, { cwd, encoding: "utf8", env: { ...process.env, GIT_TERMINAL_PROMPT: "0" }, timeout: 120_000 }, (error, stdout, stderr) =>
      resolve({ ok: !error, out: stdout.trim(), err: (stderr || error?.message || "").trim() }),
    );
  });
}

class Stop extends Error {}

async function gitOrStop(cwd: string, args: string[], message: string): Promise<string> {
  const r = await git(cwd, args);
  if (!r.ok) throw new Stop(`${message}${r.err ? ` (${r.err.split("\n")[0]})` : ""}`);
  return r.out;
}

/** Whether `root` is the top of a git checkout, rather than a folder inside some other repository. */
export async function isCheckout(root: string): Promise<boolean> {
  const r = await git(root, ["rev-parse", "--show-toplevel"]);
  return r.ok && samePath(r.out, root);
}

/** Whether two paths name the same folder, also when Windows writes one with short 8.3 names or other casing. */
function samePath(a: string, b: string): boolean {
  const real = (p: string) => {
    try {
      return fs.realpathSync.native(path.resolve(p));
    } catch {
      return path.resolve(p);
    }
  };
  const [x, y] = [real(a), real(b)];
  return process.platform === "win32" ? x.toLowerCase() === y.toLowerCase() : x === y;
}

/**
 * The built files `reviewist dev`'s outer process runs for as long as it runs: it keeps the
 * app's dev server going while Reviewist's own server restarts after an update (decision 0013).
 */
export const supervisorFiles = ["app/dev.js", "core/dev-server.js"];

/** A fingerprint of the supervisor's own files. */
export function supervisorStamp(root: string): string {
  const hash = crypto.createHash("sha256");
  for (const rel of supervisorFiles) {
    const full = path.join(root, "dist", rel);
    hash.update(`${rel}\0`).update(fs.existsSync(full) ? fs.readFileSync(full) : "").update("\0");
  }
  return hash.digest("hex");
}

/**
 * A fingerprint of everything Reviewist's own server loaded when it started: the built server
 * code (not the overlay or inbox page bundles, which reload by themselves, nor the supervisor's
 * files), database migrations and dependencies.
 */
const browserBundles = new Set(["modules/overlay/overlay.client.js", "modules/inbox/inbox.page.js"]);
const skipped = new Set([...browserBundles, ...supervisorFiles]);

export function serverStamp(root: string): string {
  const hash = crypto.createHash("sha256");
  const add = (dir: string, keep: (rel: string) => boolean) => {
    const base = path.join(root, dir);
    if (!fs.existsSync(base)) return;
    const files = (fs.readdirSync(base, { recursive: true }) as string[])
      .map((f) => f.split(path.sep).join("/"))
      .filter(keep)
      .sort();
    for (const rel of files) {
      const full = path.join(base, rel);
      if (!fs.statSync(full).isFile()) continue;
      hash.update(`${dir}/${rel}\0`).update(fs.readFileSync(full)).update("\0");
    }
  };
  // Browser bundles are read again on the next load, so they never need a restart.
  add("dist", (f) => f.endsWith(".js") && !skipped.has(f));
  add("db/migrations", () => true);
  const lock = path.join(root, "package-lock.json");
  if (fs.existsSync(lock)) hash.update(fs.readFileSync(lock));
  return hash.digest("hex");
}

/** Holds a lock file so two `reviewist dev` processes never update the same checkout at once. */
async function lockFile(root: string): Promise<string> {
  const dir = await git(root, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  return path.join(dir.ok ? dir.out : root, "reviewist-update.lock");
}

async function withLock(root: string, fn: () => Promise<void>): Promise<boolean> {
  const file = await lockFile(root);
  try {
    fs.writeFileSync(file, String(process.pid), { flag: "wx" });
  } catch {
    try {
      if (Date.now() - fs.statSync(file).mtimeMs < staleLock) return false;
      fs.rmSync(file, { force: true });
      fs.writeFileSync(file, String(process.pid), { flag: "wx" });
    } catch {
      return false;
    }
  }
  try {
    await fn();
  } finally {
    fs.rmSync(file, { force: true });
  }
  return true;
}

async function dependenciesChanged(root: string, from: string, to: string): Promise<boolean> {
  const r = await git(root, ["diff", "--name-only", from, to, "--", "package.json", "package-lock.json"]);
  return !r.ok || r.out !== "";
}

/** `npm install` when the dependencies changed between two commits, then `npm run build`. */
async function installAndBuild(root: string, from: string, to: string, run: Runner, log: (t: string) => void): Promise<void> {
  if (await dependenciesChanged(root, from, to)) {
    log("Dependencies changed: running npm install.");
    const r = await run("npm install", root);
    if (!r.ok) throw new Stop(`npm install failed. ${lastLines(r.output)}`);
  }
  log("Building Reviewist.");
  const r = await run("npm run build", root);
  if (!r.ok) throw new Stop(`The build failed. ${lastLines(r.output)}`);
}

const lastLines = (text: string) => text.trim().split(/\r?\n/).slice(-6).join("\n");

/** Stops when tracked files have changes that aren't committed. */
async function requireClean(root: string): Promise<void> {
  const status = await gitOrStop(root, ["status", "--porcelain", "--untracked-files=no"], "Git couldn't read the Reviewist folder");
  if (status !== "") throw new Stop("The Reviewist folder has uncommitted changes, so it wasn't updated. Commit or undo them.");
}

export function devUpdater(options: DevUpdaterOptions): DevUpdater {
  const { root } = options;
  const log = options.log ?? (() => {});
  const run = options.run ?? shellRunner;
  const started = serverStamp(root);
  const supervisorStarted = options.supervisorStarted ?? supervisorStamp(root);
  let restart = false;
  let changed = false;
  let state: UpdateStatus["state"] = "idle";
  let message: string | undefined;
  let lastLogged: string | undefined;
  let running: Promise<void> | undefined;

  const stop = (text: string) => {
    state = "stopped";
    message = text;
    if (text !== lastLogged) log(text);
    lastLogged = text;
  };

  async function once(): Promise<void> {
    if (!(await isCheckout(root))) return stop("Auto-update only works when Reviewist runs from a git checkout.");
    const branch = await gitOrStop(root, ["symbolic-ref", "--quiet", "--short", "HEAD"], "The Reviewist folder isn't on a branch. Run: npm run follow -- <branch>");
    await gitOrStop(root, ["rev-parse", "--abbrev-ref", "@{upstream}"], `The branch ${branch} doesn't follow a branch on GitHub. Run: npm run follow -- ${branch}`);
    await gitOrStop(root, ["fetch", "--quiet"], "Couldn't fetch from GitHub");
    const behind = Number(await gitOrStop(root, ["rev-list", "--count", "HEAD..@{upstream}"], "Git couldn't compare the branch"));
    if (behind > 0) {
      state = "updating";
      const ran = await withLock(root, async () => {
        // Another process may have pulled while this one waited.
        if (Number(await gitOrStop(root, ["rev-list", "--count", "HEAD..@{upstream}"], "Git couldn't compare the branch")) === 0) return;
        await requireClean(root);
        const ancestor = await git(root, ["merge-base", "--is-ancestor", "HEAD", "@{upstream}"]);
        if (!ancestor.ok) throw new Stop(`The branch ${branch} was rewritten on GitHub or has commits only on this PC, so it wasn't updated. Nothing was changed.`);
        const from = await gitOrStop(root, ["rev-parse", "HEAD"], "Git couldn't read the commit");
        await gitOrStop(root, ["merge", "--ff-only", "--quiet", "@{upstream}"], "Git couldn't move forward");
        const to = await gitOrStop(root, ["rev-parse", "HEAD"], "Git couldn't read the commit");
        log(`Pulled ${behind} new commit${behind === 1 ? "" : "s"} on ${branch}.`);
        await installAndBuild(root, from, to, run, log);
        log("Reviewist is up to date.");
      });
      if (!ran) {
        // Another check holds the lock; say so once, so a stuck update isn't silent.
        if (lastLogged !== "locked") log("Another Reviewist update is running, so this one waited.");
        lastLogged = "locked";
        return;
      }
    }
    state = "idle";
    message = undefined;
    lastLogged = undefined;
  }

  return {
    check() {
      running ??= (async () => {
        state = "checking";
        try {
          await once();
        } catch (err) {
          stop(err instanceof Stop ? err.message : `Auto-update failed: ${(err as Error).message}`);
        } finally {
          // Another process may have updated the checkout too, so look at what's there now, but
          // not while one is still building it.
          try {
            if (!fs.existsSync(await lockFile(root))) {
              changed = serverStamp(root) !== started;
              restart = supervisorStamp(root) !== supervisorStarted;
            }
          } catch {
            // Mid-build in another process; the next check looks again.
          }
          if (state === "checking" || state === "updating") state = "idle";
          running = undefined;
        }
      })();
      return running;
    },
    status: () => ({ state, ...(message ? { message } : {}), restart }),
    serverChanged: () => changed,
  };
}

/**
 * `npm run follow -- <branch>`: switches the checkout to a branch on GitHub and builds it.
 * Fast-forward only, like the checks; resolves with the message to show.
 */
export async function followBranch(root: string, branch: string, options: { log?: (t: string) => void; run?: Runner } = {}): Promise<string> {
  const log = options.log ?? (() => {});
  const run = options.run ?? shellRunner;
  if (!/^[\w./-]+$/.test(branch) || branch.startsWith("-") || !(await git(root, ["check-ref-format", "--branch", branch])).ok) {
    throw new Stop(`"${branch}" isn't a branch name.`);
  }
  if (!(await isCheckout(root))) throw new Stop("This Reviewist folder isn't a git checkout.");
  await requireClean(root);
  const current = (await git(root, ["symbolic-ref", "--quiet", "--short", "HEAD"])).out;
  const remote = (current && (await git(root, ["config", `branch.${current}.remote`])).out) || "origin";
  log(`Fetching ${branch} from ${remote}.`);
  await gitOrStop(root, ["fetch", "--quiet", remote, `refs/heads/${branch}:refs/remotes/${remote}/${branch}`], `Couldn't fetch ${branch}`);
  const from = await gitOrStop(root, ["rev-parse", "HEAD"], "Git couldn't read the commit");
  const upstream = `${remote}/${branch}`;
  if ((await git(root, ["rev-parse", "--verify", "--quiet", `refs/heads/${branch}`])).ok) {
    await gitOrStop(root, ["switch", "--quiet", branch], `Git couldn't switch to ${branch}`);
    await gitOrStop(root, ["branch", "--quiet", `--set-upstream-to=${upstream}`], `Git couldn't set ${branch} to follow ${upstream}`);
    if (!(await git(root, ["merge-base", "--is-ancestor", "HEAD", upstream])).ok) {
      throw new Stop(`Switched to ${branch}, but it was rewritten on GitHub or has commits only on this PC, so it wasn't updated. Nothing was changed.`);
    }
    await gitOrStop(root, ["merge", "--ff-only", "--quiet", upstream], "Git couldn't move forward");
  } else {
    await gitOrStop(root, ["switch", "--quiet", "--create", branch, "--track", upstream], `Git couldn't switch to ${branch}`);
  }
  const to = await gitOrStop(root, ["rev-parse", "HEAD"], "Git couldn't read the commit");
  await installAndBuild(root, from, to, run, log);
  return `Following ${branch}. With dev.autoUpdate on, a running reviewist dev picks it up on the next page load.`;
}
