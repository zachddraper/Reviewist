import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { changedSince, commitInfo, mainCheckout } from "./git.ts";

// The native form expands Windows short names such as RUNNER~1, as git does.
const tmp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "rv-git-")));
const run = (cwd: string, ...args: string[]) => execFileSync("git", args, { cwd, stdio: "ignore" });

test("a folder outside git is its own checkout", () => {
  const dir = tmp();
  assert.equal(mainCheckout(dir), dir);
});

test("a worktree and a subfolder lead back to the main checkout", () => {
  const repo = tmp();
  run(repo, "init", "-q");
  run(repo, "-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "--allow-empty", "-m", "x");
  fs.mkdirSync(path.join(repo, "sub"));
  assert.equal(mainCheckout(path.join(repo, "sub")), repo);
  const wt = path.join(tmp(), "wt");
  run(repo, "worktree", "add", "-q", wt);
  assert.equal(mainCheckout(wt), repo);
});

test("changedSince tells whether a file differs from a commit, uncommitted changes included", () => {
  const repo = tmp();
  run(repo, "init", "-q");
  fs.writeFileSync(path.join(repo, "a.ts"), "one\n");
  fs.writeFileSync(path.join(repo, "b.ts"), "two\n");
  run(repo, "add", ".");
  run(repo, "-c", "user.name=t", "-c", "user.email=t@example.com", "commit", "-q", "-m", "x");
  const commit = commitInfo(repo)?.commit as string;
  assert.equal(changedSince(repo, commit, "a.ts"), false);
  fs.writeFileSync(path.join(repo, "a.ts"), "changed\n");
  assert.equal(changedSince(repo, commit, "a.ts"), true);
  assert.equal(changedSince(repo, commit, "b.ts"), false);
  assert.equal(changedSince(repo, "0000000", "a.ts"), undefined);
  assert.equal(changedSince(repo, commit, "--output=x"), undefined);
  assert.equal(changedSince(tmp(), commit, "a.ts"), undefined);
});
