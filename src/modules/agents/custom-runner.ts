/**
 * Runs a custom agent's command for Reviewist, apart from it: `node custom-runner.js <run.json>`.
 * Reviewist starts this one program detached, with nothing attached; this then runs the command
 * through the system's shell with ordinary pipes, so it behaves the same on every system. It
 * hands the prompt to the command's input, appends its output to the log, and writes how it
 * ended to the exit file, which Reviewist reads even after a restart.
 */
import { spawn } from "node:child_process";
import fs from "node:fs";

export type RunnerJob = { command: string; cwd: string; promptFile: string; logFile: string; exitFile: string };

const job = JSON.parse(fs.readFileSync(process.argv[2] as string, "utf8")) as RunnerJob;
const log = fs.createWriteStream(job.logFile, { flags: "a" });
const done = (result: { code: number | null; signal?: string | null; error?: string }) => {
  fs.writeFileSync(job.exitFile, JSON.stringify(result));
  log.end(() => process.exit(0));
};
const child = spawn(job.command, {
  cwd: job.cwd,
  shell: true,
  windowsHide: true,
  stdio: ["pipe", "pipe", "pipe"],
  env: { ...process.env, REVIEWIST_PROMPT_FILE: job.promptFile },
});
child.stdout.pipe(log, { end: false });
child.stderr.pipe(log, { end: false });
child.stdin.on("error", () => undefined);
child.stdin.end(fs.readFileSync(job.promptFile));
child.once("error", (err) => done({ code: null, error: err.message }));
child.once("close", (code, signal) => done({ code, signal }));
