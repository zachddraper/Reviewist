/**
 * A custom agent: any command, run through the system's shell in a worktree Reviewist makes,
 * with the prompt on its standard input and its file path in REVIEWIST_PROMPT_FILE. A small
 * runner (custom-runner.ts) does the running, so its output reaches the log file in the run's
 * folder and how it ended is kept, on every system.
 */
import type { ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { addWorktree } from "../../core/git.ts";
import { startDetached } from "../../core/process.ts";
import type { RunnerJob } from "./custom-runner.ts";

/** The built runner next to this file, or its source when running from src (tests). */
function runnerFile(): string {
  const js = fileURLToPath(new URL("./custom-runner.js", import.meta.url));
  return fs.existsSync(js) ? js : fileURLToPath(new URL("./custom-runner.ts", import.meta.url));
}

/** How a custom run ended, once its runner has written it. */
export function exitOf(runDir: string): { code: number | null; signal?: string | null; error?: string } | undefined {
  try {
    return JSON.parse(fs.readFileSync(path.join(runDir, "exit.json"), "utf8"));
  } catch {
    return undefined;
  }
}

export function startCustom(options: {
  command: string;
  projectDir: string;
  worktree: string;
  branch: string;
  runDir: string;
  promptFile: string;
  logFile: string;
}): ChildProcess {
  addWorktree(options.projectDir, options.worktree, options.branch);
  const job: RunnerJob = { command: options.command, cwd: options.worktree, promptFile: options.promptFile, logFile: options.logFile, exitFile: path.join(options.runDir, "exit.json") };
  const jobFile = path.join(options.runDir, "run.json");
  fs.writeFileSync(jobFile, JSON.stringify(job));
  return startDetached(process.execPath, [runnerFile(), jobFile], { cwd: options.worktree, stdio: "ignore" });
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
