/** Starting the app's own dev server as a child process, on a port the gateway picks. */
import { type ChildProcess, spawn } from "node:child_process";
import net from "node:net";

/** A free port on this PC. */
export function freePort(host = "127.0.0.1"): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(0, host, () => {
      const port = (s.address() as net.AddressInfo).port;
      s.close(() => resolve(port));
    });
  });
}

/** Joins arguments back into one command line, quoting any that need it. */
export function joinArgs(args: readonly string[]): string {
  return args.map((a) => (a === "" || /[\s"'&|<>^;$`()]/.test(a) ? `"${a.replace(/(["\\$`])/g, "\\$1")}"` : a)).join(" ");
}

/**
 * Runs a dev command through the system shell, as npm scripts do, so `node_modules/.bin`
 * and the script's own syntax keep working.
 */
const groups = new Set<number>();

export function runDevServer(command: string, env: Record<string, string>, cwd: string): ChildProcess {
  // In a terminal, Ctrl+C reaches the shell and everything it started. Without one (an
  // agent, a script), outside Windows they get their own process group, so stopping it
  // reaches the dev server itself and not only the shell.
  const ownGroup = process.platform !== "win32" && process.stdin.isTTY !== true;
  const child = spawn(command, { cwd, env: { ...process.env, ...env }, shell: true, stdio: "inherit", detached: ownGroup });
  if (ownGroup && child.pid) {
    const pid = child.pid;
    groups.add(pid);
    const cleanup = () => signalGroup(pid, "SIGTERM");
    process.on("exit", cleanup);
    child.once("exit", () => {
      process.off("exit", cleanup);
      groups.delete(pid);
    });
  }
  return child;
}

function signalGroup(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(-pid, signal);
  } catch {
    // Already gone.
  }
}

/** Stops a dev server started by runDevServer, with everything it started. */
export function stopDevServer(child: ChildProcess): void {
  if (child.exitCode !== null || child.signalCode !== null) return;
  if (child.pid && groups.has(child.pid)) signalGroup(child.pid, "SIGTERM");
  else child.kill("SIGTERM");
}
