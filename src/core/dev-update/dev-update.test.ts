import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { devUpdater, followBranch, type Runner, serverStamp } from "./index.ts";

Object.assign(process.env, {
  GIT_AUTHOR_NAME: "Test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "Test",
  GIT_COMMITTER_EMAIL: "test@example.com",
  // Keep files as written, also where git turns line endings into CRLF by default (Windows).
  GIT_CONFIG_COUNT: "1",
  GIT_CONFIG_KEY_0: "core.autocrlf",
  GIT_CONFIG_VALUE_0: "false",
});

const git = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

/** A "GitHub" repository, a second clone to push from, and the checkout Reviewist runs from. */
function setup() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), "rv-update-"));
  const remote = path.join(base, "remote.git");
  const pusher = path.join(base, "pusher");
  const root = path.join(base, "reviewist");
  git(base, "init", "-q", "--bare", "-b", "dev", remote);
  git(base, "clone", "-q", remote, pusher);
  git(pusher, "switch", "-q", "-c", "dev");
  fs.writeFileSync(path.join(pusher, "package.json"), "{}\n");
  fs.writeFileSync(path.join(pusher, "app.txt"), "one\n");
  fs.writeFileSync(path.join(pusher, ".gitignore"), "dist/\n");
  git(pusher, "add", ".");
  git(pusher, "commit", "-q", "-m", "first");
  git(pusher, "push", "-q", "-u", "origin", "dev");
  git(base, "clone", "-q", "-b", "dev", remote, root);
  // The build "compiles" app.txt into the server code.
  fs.mkdirSync(path.join(root, "dist"));
  fs.writeFileSync(path.join(root, "dist", "server.js"), "one\n");
  const ran: string[] = [];
  const run: Runner = async (command, cwd) => {
    ran.push(command);
    if (command === "npm run build") {
      const src = fs.readFileSync(path.join(cwd, "app.txt"), "utf8");
      if (src.includes("broken")) return { ok: false, output: "error TS1005: ';' expected." };
      if (!src.includes("overlay only")) fs.writeFileSync(path.join(cwd, "dist", "server.js"), src);
    }
    return { ok: true, output: "" };
  };
  const push = (file: string, text: string, message = "change") => {
    fs.writeFileSync(path.join(pusher, file), text);
    git(pusher, "commit", "-q", "-am", message);
    git(pusher, "push", "-q");
  };
  const logs: string[] = [];
  const updater = devUpdater({ root, run, log: (t) => logs.push(t) });
  return { base, remote, pusher, root, ran, push, logs, updater };
}

test("does nothing when the branch has no new commits", async () => {
  const t = setup();
  await t.updater.check();
  assert.deepEqual(t.updater.status(), { state: "idle", restart: false });
  assert.deepEqual(t.ran, []);
});

test("pulls new commits and builds; an overlay-only change needs no restart, a server change restarts Reviewist's own server", async () => {
  const t = setup();
  t.push("app.txt", "one\noverlay only\n");
  await t.updater.check();
  assert.equal(fs.readFileSync(path.join(t.root, "app.txt"), "utf8"), "one\noverlay only\n");
  assert.deepEqual(t.ran, ["npm run build"], "no install when the dependencies didn't change");
  assert.deepEqual(t.updater.status(), { state: "idle", restart: false });
  assert.equal(t.updater.serverChanged(), false);

  t.push("app.txt", "two\n");
  await t.updater.check();
  assert.deepEqual(t.updater.status(), { state: "idle", restart: false }, "the supervisor's own files didn't change");
  assert.equal(t.updater.serverChanged(), true);
  assert.ok(t.logs.some((l) => /Pulled 1 new commit on dev/.test(l)), t.logs.join("\n"));
});

test("installs first when the dependencies changed", async () => {
  const t = setup();
  t.push("package.json", '{ "dependencies": {} }\n');
  await t.updater.check();
  assert.deepEqual(t.ran, ["npm install", "npm run build"]);
});

test("one check at a time", async () => {
  const t = setup();
  t.push("app.txt", "two\n");
  const a = t.updater.check();
  const b = t.updater.check();
  assert.equal(a, b);
  await a;
  assert.deepEqual(t.ran, ["npm run build"]);
});

test("stops, without changing anything, on uncommitted changes", async () => {
  const t = setup();
  t.push("app.txt", "two\n");
  fs.writeFileSync(path.join(t.root, "app.txt"), "my own edit\n");
  const head = git(t.root, "rev-parse", "HEAD");
  await t.updater.check();
  const s = t.updater.status();
  assert.equal(s.state, "stopped");
  assert.match(s.message ?? "", /uncommitted changes/);
  assert.equal(git(t.root, "rev-parse", "HEAD"), head);
  assert.equal(fs.readFileSync(path.join(t.root, "app.txt"), "utf8"), "my own edit\n");
  // Said once, not on every page load.
  await t.updater.check();
  assert.equal(t.logs.filter((l) => /uncommitted/.test(l)).length, 1);
  // Once the edit is undone, the next check goes ahead.
  git(t.root, "checkout", "--", "app.txt");
  await t.updater.check();
  assert.equal(t.updater.status().state, "idle");
  assert.equal(fs.readFileSync(path.join(t.root, "app.txt"), "utf8"), "two\n");
});

test("stops on a rewritten branch and keeps the local commits", async () => {
  const t = setup();
  t.push("app.txt", "two\n");
  await t.updater.check();
  git(t.pusher, "reset", "-q", "--hard", "HEAD~1");
  fs.writeFileSync(path.join(t.pusher, "app.txt"), "rewritten\n");
  git(t.pusher, "commit", "-q", "-am", "rewrite");
  git(t.pusher, "push", "-q", "--force");
  const head = git(t.root, "rev-parse", "HEAD");
  await t.updater.check();
  assert.equal(t.updater.status().state, "stopped");
  assert.match(t.updater.status().message ?? "", /rewritten/);
  assert.equal(git(t.root, "rev-parse", "HEAD"), head);
});

test("says so when the build fails", async () => {
  const t = setup();
  t.push("app.txt", "broken\n");
  await t.updater.check();
  assert.equal(t.updater.status().state, "stopped");
  assert.match(t.updater.status().message ?? "", /build failed[\s\S]*TS1005/);
});

test("stops when the folder isn't on a branch, or isn't a checkout", async () => {
  const t = setup();
  git(t.root, "switch", "-q", "--detach");
  await t.updater.check();
  assert.match(t.updater.status().message ?? "", /isn't on a branch/);

  const plain = fs.mkdtempSync(path.join(os.tmpdir(), "rv-plain-"));
  const u = devUpdater({ root: plain, run: async () => ({ ok: true, output: "" }) });
  await u.check();
  assert.match(u.status().message ?? "", /git checkout/);
});

test("the server stamp ignores the overlay and inbox page bundles", () => {
  const t = setup();
  const before = serverStamp(t.root);
  fs.mkdirSync(path.join(t.root, "dist", "modules", "overlay"), { recursive: true });
  fs.mkdirSync(path.join(t.root, "dist", "modules", "inbox"), { recursive: true });
  fs.writeFileSync(path.join(t.root, "dist", "modules", "overlay", "overlay.client.js"), "new();");
  fs.writeFileSync(path.join(t.root, "dist", "modules", "inbox", "inbox.page.js"), "page();");
  assert.equal(serverStamp(t.root), before);
  fs.writeFileSync(path.join(t.root, "dist", "modules", "overlay", "index.js"), "server();");
  assert.notEqual(serverStamp(t.root), before);
});

test("follow switches to another branch, builds it, and keeps following it", async () => {
  const t = setup();
  git(t.pusher, "switch", "-q", "-c", "claude/step-4");
  fs.writeFileSync(path.join(t.pusher, "app.txt"), "step 4\n");
  git(t.pusher, "commit", "-q", "-am", "step 4");
  git(t.pusher, "push", "-q", "-u", "origin", "claude/step-4");
  const ran: string[] = [];
  const run: Runner = async (c) => (ran.push(c), { ok: true, output: "" });

  assert.match(await followBranch(t.root, "claude/step-4", { run }), /Following claude\/step-4/);
  assert.equal(git(t.root, "branch", "--show-current"), "claude/step-4");
  assert.equal(fs.readFileSync(path.join(t.root, "app.txt"), "utf8"), "step 4\n");
  assert.deepEqual(ran, ["npm run build"]);

  t.push("app.txt", "step 4, fixed\n");
  await t.updater.check();
  assert.equal(fs.readFileSync(path.join(t.root, "app.txt"), "utf8"), "step 4, fixed\n");

  // Back to a branch that already exists here, moving it forward.
  git(t.pusher, "switch", "-q", "dev");
  t.push("app.txt", "dev moved\n");
  await followBranch(t.root, "dev", { run });
  assert.equal(fs.readFileSync(path.join(t.root, "app.txt"), "utf8"), "dev moved\n");
});

test("follow refuses bad names and uncommitted changes", async () => {
  const t = setup();
  const run: Runner = async () => ({ ok: true, output: "" });
  await assert.rejects(followBranch(t.root, "--upload-pack=x", { run }), /isn't a branch name/);
  await assert.rejects(followBranch(t.root, "a..b", { run }), /isn't a branch name/);
  fs.writeFileSync(path.join(t.root, "app.txt"), "mine\n");
  await assert.rejects(followBranch(t.root, "dev", { run }), /uncommitted changes/);
});

test("a change to the supervisor's own files still needs reviewist dev restarted by hand", async () => {
  const t = setup();
  fs.mkdirSync(path.join(t.root, "dist", "app"), { recursive: true });
  fs.writeFileSync(path.join(t.root, "dist", "app", "dev.js"), "one\n");
  const updater = devUpdater({ root: t.root, run: async () => ({ ok: true, output: "" }) });
  fs.writeFileSync(path.join(t.root, "dist", "app", "dev.js"), "two\n");
  await updater.check();
  assert.equal(updater.status().restart, true);
  assert.equal(updater.serverChanged(), false, "the supervisor's files aren't part of the server stamp");
});
