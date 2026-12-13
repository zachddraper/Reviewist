import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { mainCheckout } from "./git.ts";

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
