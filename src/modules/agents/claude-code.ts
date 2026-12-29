/**
 * Claude Code as an agent: a background session (`claude --bg`) in a worktree of its own,
 * which the inbox follows with `claude agents` and `claude logs`, and which moves to the
 * Claude desktop app with `claude --desktop --resume` once it stops (decision 0003).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findExecutable, openInConsole, runProgram } from "../../core/process.ts";
import type { Check, RunState } from "./types.ts";

/** The `claude` program; REVIEWIST_CLAUDE points at another one (tests use a stand-in). */
export function claudeProgram(): string | undefined {
  const own = process.env.REVIEWIST_CLAUDE;
  if (own && own.trim()) return own.trim();
  return findExecutable("claude");
}

const missing = (): Check => ({
  ok: false,
  text: "Claude Code's command-line tool isn't installed",
  fix: "Install it from https://code.claude.com, then open a new terminal.",
});

/** Where Claude Code keeps its settings, including which folders it trusts. */
function claudeConfigFile(): string {
  const dir = process.env.CLAUDE_CONFIG_DIR;
  return dir ? path.join(dir, ".claude.json") : path.join(os.homedir(), ".claude.json");
}

const samePath = (a: string, b: string) => {
  const norm = (p: string) => {
    const n = path.resolve(p).replace(/\\/g, "/").replace(/\/+$/, "");
    return process.platform === "win32" || process.platform === "darwin" ? n.toLowerCase() : n;
  };
  return norm(a) === norm(b);
};

/** Whether Claude trusts `dir`: true, false, or undefined when its settings can't be read. */
export function trustsFolder(dir: string, file = claudeConfigFile()): boolean | undefined {
  let config: { projects?: Record<string, { hasTrustDialogAccepted?: boolean }> };
  try {
    config = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
  // Trusting a folder covers the folders inside it. Windows can spell a folder two ways
  // (C:\Users\RUNNER~1 or the long name), so the system's own spelling is tried too.
  const spellings = new Set([path.resolve(dir)]);
  try {
    spellings.add(fs.realpathSync.native(dir));
  } catch {
    // It doesn't exist here.
  }
  for (const [p, v] of Object.entries(config.projects ?? {})) {
    if (!v?.hasTrustDialogAccepted) continue;
    for (const start of spellings) {
      let d = start;
      for (;;) {
        if (samePath(p, d)) return true;
        const up = path.dirname(d);
        if (up === d) break;
        d = up;
      }
    }
  }
  return false;
}

/** What Send needs from Claude Code: installed, signed in on the command line, and trusting the project. */
export async function claudeChecks(projectDir?: string): Promise<Check[]> {
  const claude = claudeProgram();
  if (!claude) return [missing()];
  const checks: Check[] = [];
  const version = await runProgram(claude, ["--version"], { timeoutMs: 15_000 });
  if (version.code !== 0) return [missing()];
  checks.push({ ok: true, text: `Claude Code ${version.stdout.trim().split(/\s/)[0] ?? ""} is installed`.replace(/\s+is/, " is") });
  const auth = await runProgram(claude, ["auth", "status", "--json"], { timeoutMs: 15_000 });
  let signedIn: boolean | undefined;
  try {
    signedIn = (JSON.parse(auth.stdout) as { loggedIn?: boolean }).loggedIn === true;
  } catch {
    signedIn = undefined;
  }
  checks.push(
    signedIn === true
      ? { ok: true, text: "Signed in on the command line" }
      : {
          ok: signedIn,
          text: signedIn === false ? "Not signed in on the command line (separate from the desktop app)" : "Couldn't tell whether the command line is signed in",
          fix: "Run: claude auth login",
        },
  );
  if (projectDir) {
    const trusted = trustsFolder(projectDir);
    const name = path.basename(projectDir);
    checks.push(
      trusted === true
        ? { ok: true, text: `Claude trusts ${name}` }
        : {
            ok: trusted,
            text: trusted === false ? `Claude doesn't trust ${name} yet` : `Couldn't tell whether Claude trusts ${name}`,
            fix: `Run claude in ${projectDir} once and accept the prompt.`,
          },
    );
  }
  return checks;
}

export type ClaudeStart = { session: string; worktree: string };

/** The session and worktree name for a run, without spaces, so commands take it as is. */
export const sessionName = (abbreviation: string, runId: number) => `reviewist-${abbreviation.toLowerCase()}-${runId}`;

/**
 * Starts the background session in its own worktree of the project, with the prompt as its
 * argument. A folder outside the project, such as Reviewist's own, would have to be trusted in
 * Claude first (decision 0011), so the prompt isn't handed over as a file.
 */
export async function startClaude(options: {
  projectDir: string;
  session: string;
  prompt: string;
  permissionMode: string;
  allowedCommand: string;
}): Promise<ClaudeStart> {
  const claude = claudeProgram();
  if (!claude) throw new Error(`${missing().text}. ${missing().fix}`);
  const args = [
    "--bg",
    "--name",
    options.session,
    "--worktree",
    options.session,
    "--permission-mode",
    options.permissionMode,
  ];
  // With accept-edits only, Reviewist's own note commands still need no answer.
  if (options.permissionMode === "acceptEdits") args.push("--allowedTools", `Bash(${options.allowedCommand} note:*)`);
  // Windows runs a .cmd \`claude\` through its shell, where a line break ends the command.
  args.push(/\.(cmd|bat)$/i.test(claude) ? options.prompt.replace(/\s*\n\s*/g, " ") : options.prompt);
  const r = await runProgram(claude, args, { cwd: options.projectDir, timeoutMs: 60_000 });
  if (r.code !== 0) {
    const said = (r.stderr || r.stdout).trim().split(/\r?\n/).slice(-3).join(" ");
    throw new Error(`Claude Code didn't start: ${said || `exit code ${r.code}`}`);
  }
  return { session: options.session, worktree: path.join(options.projectDir, ".claude", "worktrees", options.session) };
}

/**
 * Continues a stopped background session with a new prompt, in the folder it worked in
 * (`claude --resume <session id> --bg`). It passes no other flags: the session keeps its own
 * name, permission mode and allowed tools, and Claude Code starts a copy under a new id when a
 * resume passes flags, or when the session's process is still alive (so stop it first).
 */
export async function resumeClaude(options: { cwd: string; sessionId: string; prompt: string }): Promise<void> {
  const claude = claudeProgram();
  if (!claude) throw new Error(`${missing().text}. ${missing().fix}`);
  const args = ["--resume", options.sessionId, "--bg"];
  args.push(/\.(cmd|bat)$/i.test(claude) ? options.prompt.replace(/\s*\n\s*/g, " ") : options.prompt);
  const r = await runProgram(claude, args, { cwd: options.cwd, timeoutMs: 60_000 });
  if (r.code !== 0) {
    const said = (r.stderr || r.stdout).trim().split(/\r?\n/).slice(-3).join(" ");
    throw new Error(`Claude Code didn't resume: ${said || `exit code ${r.code}`}`);
  }
}

/** Maps the state words `claude agents --json` uses (state, or status while it runs) to the inbox's own. */
export function stateFrom(word: string): RunState | undefined {
  const w = word.toLowerCase();
  if (/wait|input|permission|block|ask|question|prompt/.test(w)) return "waiting";
  if (/fail|error|crash/.test(w)) return "failed";
  if (/stop|kill|cancel/.test(w)) return "stopped";
  if (/done|exit|complete|finish|idle|end|succe/.test(w)) return "finished";
  if (/run|work|busy|active|start|think|progress/.test(w)) return "working";
  return undefined;
}

/** What `claude agents --json` says about one session. */
export type SessionInfo = { state?: RunState; id?: string; sessionId?: string; cwd?: string; running?: boolean };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Each session named in `names`, from `claude agents --json --all`. A session is found by its
 * `name` (or any field holding it); its state comes from `state` (working, blocked, done,
 * failed, stopped), then `status`; `sessionId` is the full id that `claude --resume` takes.
 */
export function parseSessions(text: string, names: readonly string[]): Map<string, SessionInfo> {
  const found = new Map<string, SessionInfo>();
  let list: unknown;
  try {
    list = JSON.parse(text);
  } catch {
    return found;
  }
  const items = Array.isArray(list) ? list : Array.isArray((list as { sessions?: unknown })?.sessions) ? (list as { sessions: unknown[] }).sessions : [];
  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const values = Object.values(o).filter((v): v is string => typeof v === "string");
    const name = names.find((n) => o.name === n) ?? names.find((n) => values.some((v) => v === n || v.endsWith(`/${n}`) || v.endsWith(`\\${n}`)));
    if (!name) continue;
    const word = [o.state, o.status, o.phase].find((v): v is string => typeof v === "string");
    const info: SessionInfo = {};
    // A background session whose turn ended stays alive as state blocked, status idle: it's
    // waiting for its next prompt, not for a permission answer, so its turn is finished.
    const idle = typeof o.status === "string" && /^idle$/i.test(o.status);
    const state = idle && typeof o.state === "string" && /block/i.test(o.state) ? "finished" : word ? stateFrom(word) : undefined;
    if (state) info.state = state;
    if (typeof o.id === "string" && /^[\w-]+$/.test(o.id)) info.id = o.id;
    if (typeof o.sessionId === "string" && uuid.test(o.sessionId)) info.sessionId = o.sessionId;
    // A pid is listed only while the session's process is alive, even once it's done.
    if (typeof o.pid === "number") info.running = true;
    if (typeof o.cwd === "string" && o.cwd) info.cwd = o.cwd;
    found.set(name, info);
  }
  return found;
}

export async function claudeSessions(projectDir: string, names: readonly string[]): Promise<Map<string, SessionInfo> | undefined> {
  const claude = claudeProgram();
  if (!claude) return undefined;
  // Not filtered with --cwd: Claude Code puts a session's worktree at the repository's root,
  // which is outside the project folder when the app sits inside a bigger repository. Each
  // session's name is Reviewist's own (it holds the run id), so the name finds it.
  const r = await runProgram(claude, ["agents", "--json", "--all"], { cwd: projectDir });
  if (r.code !== 0) return undefined;
  return parseSessions(r.stdout, names);
}

/**
 * The newest transcript's id in Claude Code's folder for `dir`
 * (`<config>/projects/<dir with every other character than a letter or digit as ->/<id>.jsonl`).
 */
export function newestTranscript(dir: string, configDir = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude")): string | undefined {
  const folder = path.join(configDir, "projects", path.resolve(dir).replace(/[^a-zA-Z0-9]/g, "-"));
  let newest: { id: string; time: number } | undefined;
  try {
    for (const f of fs.readdirSync(folder)) {
      const id = f.replace(/\.jsonl$/, "");
      if (id === f || !uuid.test(id)) continue;
      const time = fs.statSync(path.join(folder, f)).mtimeMs;
      if (!newest || time > newest.time) newest = { id, time };
    }
  } catch {
    return undefined;
  }
  return newest?.id;
}

/** What opening a background session needs: its ids, folder, and whether its process is alive. */
export type ResumeTarget = { sessionId: string; cwd: string; id?: string; running: boolean };

export async function resumeTarget(session: string, projectDir: string, worktree?: string): Promise<ResumeTarget | undefined> {
  const info = (await claudeSessions(projectDir, [session]))?.get(session);
  const cwd = [info?.cwd, worktree].find((d): d is string => !!d && fs.existsSync(d)) ?? projectDir;
  const sessionId = info?.sessionId ?? newestTranscript(cwd);
  if (!sessionId) return undefined;
  return { sessionId, cwd, ...(info?.id ? { id: info.id } : {}), running: info?.running === true };
}

// Terminal colours and the box drawing Claude Code's screen uses.
// eslint-disable-next-line no-control-regex
const ansi = /\u001b\[[0-9;?]*[ -/]*[@-~]|\u001b\][^\u0007]*\u0007/g;

/** The session's recent output, cleaned up to read as text. */
export async function claudeLog(session: string, cwd: string): Promise<string> {
  const claude = claudeProgram();
  if (!claude) return "";
  const r = await runProgram(claude, ["logs", session], { cwd });
  return (r.stdout || r.stderr)
    .replace(ansi, "")
    .split(/\r?\n/)
    .map((l) => l.replace(/[─-╿▀-▟]/g, "").trimEnd())
    .filter((l) => l.trim() !== "")
    .join("\n");
}

/** The last line of output that says something: the run's last activity. */
export function lastActivity(log: string): string | undefined {
  const lines = log.split("\n").map((l) => l.trim()).filter((l) => l.length > 2 && !/^[>❯$#]\s*$/.test(l));
  return lines.at(-1)?.replace(/^[>❯⏺●•*]\s+/, "").slice(0, 200);
}

/** Stops a background session. `claude stop` takes the session's short id, so it's looked up by name. */
export async function stopClaude(session: string, cwd: string, id?: string): Promise<void> {
  const claude = claudeProgram();
  if (!claude) return;
  const short = id ?? (await claudeSessions(cwd, [session]))?.get(session)?.id;
  await runProgram(claude, ["stop", short ?? session], { cwd });
}

/**
 * Opens the session in the Claude desktop app. `claude --desktop` needs a console window of its
 * own, so it opens in one that stays open if the command fails. Returns the command to run by
 * hand when no window can open.
 */
export function openInDesktop(sessionId: string, cwd: string): { opened: boolean; command: string } {
  const claude = claudeProgram() ?? "claude";
  const command = `claude --desktop --resume ${sessionId}`;
  return { opened: openInConsole(claude, ["--desktop", "--resume", sessionId], cwd), command };
}

/** Opens a session whose process is still alive in a console with `claude attach`, which leaves it running. */
export function attachInConsole(id: string, cwd: string): { opened: boolean; command: string } {
  const claude = claudeProgram() ?? "claude";
  return { opened: openInConsole(claude, ["attach", id], cwd), command: `claude attach ${id}` };
}
