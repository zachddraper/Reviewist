/**
 * Starting and stopping programs on this PC the same way on Windows, macOS and Linux:
 * finding a program on PATH, running it without a shell where possible, and stopping a
 * program with everything it started.
 */
import { type ChildProcess, execFile, spawn, type SpawnOptions } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const windows = process.platform === "win32";

/** The full path of `name` on PATH, or undefined. On Windows it tries PATHEXT (.exe, .cmd, ...). */
export function findExecutable(name: string, env: NodeJS.ProcessEnv = process.env): string | undefined {
  if (path.isAbsolute(name)) return fs.existsSync(name) ? name : undefined;
  const dirs = (env.PATH ?? env.Path ?? "").split(path.delimiter).filter(Boolean);
  const exts = windows ? (env.PATHEXT ?? ".EXE;.CMD;.BAT;.COM").split(";").filter(Boolean) : [""];
  for (const dir of dirs) {
    for (const ext of exts) {
      const file = path.join(dir, name + ext.toLowerCase());
      try {
        if (fs.statSync(file).isFile()) return file;
      } catch {
        // Not here.
      }
    }
  }
  return undefined;
}

/** Windows runs .cmd and .bat files only through its shell; quotes each argument for it. */
function launch(file: string, args: readonly string[]): { file: string; args: string[]; shell: boolean } {
  if (windows && /\.(cmd|bat)$/i.test(file)) {
    for (const a of args) if (/["%^&|<>\r\n]/.test(a)) throw new Error(`Can't pass ${JSON.stringify(a)} to ${path.basename(file)} safely.`);
    return { file: `"${file}"`, args: args.map((a) => `"${a}"`), shell: true };
  }
  return { file, args: [...args], shell: false };
}

export type RunResult = { code: number; stdout: string; stderr: string };

/**
 * Runs a program to the end and collects its output. Never throws for a non-zero exit.
 * `input` is written to its standard input, which keeps secrets off the command line.
 */
export function runProgram(file: string, args: readonly string[], options: { cwd?: string; timeoutMs?: number; env?: NodeJS.ProcessEnv; input?: string } = {}): Promise<RunResult> {
  return new Promise((resolve) => {
    let l;
    try {
      l = launch(file, args);
    } catch (err) {
      return resolve({ code: -1, stdout: "", stderr: (err as Error).message });
    }
    const child = execFile(
      l.file,
      l.args,
      { cwd: options.cwd, env: options.env, shell: l.shell, timeout: options.timeoutMs ?? 20_000, windowsHide: true, maxBuffer: 4 * 1024 * 1024, encoding: "utf8" },
      (err, stdout, stderr) => {
        const code = err ? (typeof (err as { code?: unknown }).code === "number" ? ((err as { code: number }).code) : -1) : 0;
        resolve({ code, stdout: String(stdout ?? ""), stderr: String(stderr ?? (err ? err.message : "")) || (err && code === -1 ? err.message : "") });
      },
    );
    if (options.input !== undefined) {
      child.stdin?.on("error", () => {});
      child.stdin?.end(options.input);
    }
  });
}

/** Starts a program that keeps running after Reviewist stops, with no window. */
export function startDetached(file: string, args: readonly string[], options: SpawnOptions): ChildProcess {
  const l = launch(file, args);
  const child = spawn(l.file, l.args, { ...options, shell: l.shell, detached: true, windowsHide: true });
  child.unref();
  return child;
}

/** Whether a process with this id is running. */
export function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === "EPERM";
  }
}

/** Stops a process started with startDetached, and what it started. */
export async function stopTree(pid: number): Promise<void> {
  if (windows) {
    await runProgram("taskkill", ["/pid", String(pid), "/t", "/f"]);
    return;
  }
  try {
    process.kill(-pid, "SIGTERM"); // Detached, so it leads its own process group.
  } catch {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      // Already gone.
    }
  }
}

/**
 * Runs a program in a new console window the person can see. Some programs, such as
 * `claude --desktop`, refuse to run without one. If the program fails, the window stays open
 * until a key is pressed so its message can be read. Returns false where Reviewist has no
 * way to open one; the caller then says what to run.
 */
export function openInConsole(file: string, args: readonly string[], cwd: string): boolean {
  for (const a of args) if (!/^[\w.:/\\-]+$/.test(a)) throw new Error(`Can't pass ${JSON.stringify(a)} to a new console safely.`);
  if (/["%^&|<>\r\n]/.test(file)) throw new Error(`Can't run ${JSON.stringify(file)} in a new console safely.`);
  if (windows) {
    // A small batch file: `call` so a .cmd program returns here, then pause if it failed.
    // `start` opens it in a new console window with its own input and output.
    const script = path.join(os.tmpdir(), `reviewist-open-${process.pid}-${Date.now()}.cmd`);
    fs.writeFileSync(script, ["@echo off", `call "${file}" ${args.join(" ")}`, "if errorlevel 1 pause", 'del "%~f0" & exit /b', ""].join("\r\n"));
    const child = spawn("cmd.exe", ["/d", "/c", "start", '"Reviewist"', "cmd", "/d", "/c", `"${script}"`], { cwd, detached: true, stdio: "ignore", windowsHide: false, windowsVerbatimArguments: true });
    child.unref();
    return true;
  }
  const quote = (a: string) => `'${a.replace(/'/g, "'\\''")}'`;
  const line = [file, ...args].map(quote).join(" ");
  if (process.platform === "darwin") {
    // Terminal keeps the window (and the program's message) open after the program ends.
    const shell = `cd ${quote(cwd)} && ${line}`.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    const script = `tell application "Terminal" to do script "${shell}"`;
    const child = spawn("osascript", ["-e", script, "-e", 'tell application "Terminal" to activate'], { detached: true, stdio: "ignore" });
    child.unref();
    return true;
  }
  const terminal = findExecutable("x-terminal-emulator");
  if (!terminal) return false;
  const child = spawn(terminal, ["-e", "sh", "-c", '"$0" "$@" || { echo; echo "Press Enter to close."; read -r _; }', file, ...args], { cwd, detached: true, stdio: "ignore" });
  child.unref();
  return true;
}
