/**
 * A custom agent: any command, run through the system's shell in a worktree Reviewist makes,
 * with the prompt on its standard input and its file path in REVIEWIST_PROMPT_FILE. Its output
 * goes to a log file in the run's folder.
 */
import type { ChildProcess } from "node:child_process";
import fs from "node:fs";
import { addWorktree } from "../../core/git.ts";
import { startShellDetached } from "../../core/process.ts";

export function startCustom(options: {
  command: string;
  projectDir: string;
  worktree: string;
  branch: string;
  promptFile: string;
  logFile: string;
}): ChildProcess {
  addWorktree(options.projectDir, options.worktree, options.branch);
  const log = fs.openSync(options.logFile, "a");
  try {
    const child = startShellDetached(options.command, {
      cwd: options.worktree,
      stdio: ["pipe", log, log],
      env: { ...process.env, REVIEWIST_PROMPT_FILE: options.promptFile },
    });
    // The prompt goes in through a pipe, which works the same on every system.
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(fs.readFileSync(options.promptFile));
    return child;
  } finally {
    fs.closeSync(log);
  }
}

/** The end of a log file, at most `max` bytes. */
export function tail(file: string, max = 16_000): string {
  try {
    const fd = fs.openSync(file, "r");
    try {
      const size = fs.fstatSync(fd).size;
      const start = Math.max(0, size - max);
      const buf = Buffer.alloc(size - start);
      fs.readSync(fd, buf, 0, buf.length, start);
      return buf.toString("utf8");
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return "";
  }
}
