/**
 * Sending notes to an agent, and following each session: what the inbox and the
 * `reviewist send` and `runs` commands use.
 */
import fs from "node:fs";
import path from "node:path";
import type { Database } from "../../core/db/index.ts";
import { reviewistHome } from "../../core/home.ts";
import { isRepository } from "../../core/git.ts";
import { isRunning, stopTree } from "../../core/process.ts";
import { findNote, isUnreadable, NoteError, parseId, resolveRef } from "../notes/index.ts";
import { getSetting } from "../settings/index.ts";
import { type App, findAppByAbbreviation, listApps } from "../setup/index.ts";
import { attachInConsole, claudeChecks, claudeLog, claudeSessions, lastActivity, openInDesktop, resumeTarget, sessionName, startClaude, stopClaude, waitForExit } from "./claude-code.ts";
import { exitOf, startCustom, tail } from "./custom.ts";
import { buildPrompt, reviewistCommand } from "./prompt.ts";
import { createRun, getRun, isEnded, listRuns, type Run, updateRun } from "./runs.ts";
import { AgentError, defaultAgent, findAgent, listAgents } from "./store.ts";
import type { AgentsData, Check, RunInfo, RunState } from "./types.ts";

/** At most this many notes go to one session. */
export const maxNotesPerSend = 20;

export type Chosen = { app: App; ids: string[] };

/** The open notes `refs` names, all in one app. Throws AgentError with a reason otherwise. */
export function chooseNotes(db: Database, refs: readonly string[], appHint?: string): Chosen {
  if (refs.length === 0) throw new AgentError("Choose at least one note.");
  if (refs.length > maxNotesPerSend) throw new AgentError(`Send at most ${maxNotesPerSend} notes at once.`);
  let app: App | undefined = appHint ? findAppByAbbreviation(db, appHint) : undefined;
  if (appHint && !app) throw new AgentError(`No connected app uses ${appHint.toUpperCase()}.`);
  const ids: string[] = [];
  for (const ref of refs) {
    const id = resolveRef(String(ref)) ?? resolveRef(String(ref), app?.abbreviation);
    const abbreviation = id ? parseId(id)?.abbreviation : undefined;
    if (!id || !abbreviation) throw new AgentError(`${ref} isn't a note ID. Use FB-42, or 42 with --app.`);
    const owner = findAppByAbbreviation(db, abbreviation);
    if (!owner) throw new AgentError(`No connected app uses ${abbreviation}.`);
    if (app && owner.id !== app.id) throw new AgentError("Choose notes from one app at a time: each session works in one project.");
    app = owner;
    let note;
    try {
      note = findNote(owner.projectDir, id, owner.abbreviation);
    } catch (err) {
      if (err instanceof NoteError) throw new AgentError(err.message);
      throw err;
    }
    if (isUnreadable(note)) throw new AgentError(`${id} can't be read: ${note.problem}`);
    if (note.archived) throw new AgentError(`${id} is closed. Reopen it first.`);
    if (!ids.includes(note.id)) ids.push(note.id);
  }
  return { app: app as App, ids };
}

export function promptFor(db: Database, refs: readonly string[], options: { agent?: string; app?: string } = {}): string {
  const { app, ids } = chooseNotes(db, refs, options.app);
  const by = (options.agent ? findAgent(db, options.agent) : defaultAgent(db, app.id))?.name ?? "Agent";
  return buildPrompt({ appName: app.name, abbreviation: app.abbreviation, notes: ids, by, inWorktree: false });
}

export async function checksFor(db: Database, appAbbreviation?: string): Promise<Check[]> {
  const app = appAbbreviation ? findAppByAbbreviation(db, appAbbreviation) : undefined;
  const checks = await claudeChecks(app?.projectDir);
  if (app && !isRepository(app.projectDir)) checks.push({ ok: false, text: `${app.name} isn't a git repository`, fix: "Sending needs git, for the session's own worktree." });
  return checks;
}

const runsHome = () => path.join(reviewistHome(), "runs");
const worktreesHome = () => path.join(reviewistHome(), "worktrees");

/** Starts a session for the chosen notes with the named agent, or the default one. */
export async function sendNotes(db: Database, refs: readonly string[], options: { agent?: string; app?: string } = {}): Promise<Run> {
  const { app, ids } = chooseNotes(db, refs, options.app);
  const agent = options.agent ? findAgent(db, options.agent) : defaultAgent(db, app.id);
  if (!agent) throw new AgentError(options.agent ? `There's no agent called ${options.agent}.` : "Set up an agent first: reviewist agents add Claude --type claude-code");
  if (!isRepository(app.projectDir)) throw new AgentError(`${app.name} isn't a git repository. Sending needs git, for the session's own worktree.`);
  if (agent.type === "claude-code") {
    const failed = (await claudeChecks(app.projectDir)).find((c) => c.ok === false);
    if (failed) throw new AgentError(`${failed.text}. ${failed.fix ?? ""}`.trim());
  }

  const run = createRun(db, { appId: app.id, agentId: agent.id, agentName: agent.name, agentType: agent.type, notes: ids, runDir: "" });
  const runDir = path.join(runsHome(), String(run.id));
  fs.mkdirSync(runDir, { recursive: true });
  const cli = reviewistCommand();
  const promptFile = path.join(runDir, "prompt.md");
  const prompt = buildPrompt({ appName: app.name, abbreviation: app.abbreviation, notes: ids, by: agent.name, inWorktree: true, cli });
  fs.writeFileSync(promptFile, prompt);
  updateRun(db, run.id, { runDir });

  try {
    const name = sessionName(app.abbreviation, run.id);
    if (agent.type === "claude-code") {
      const started = await startClaude({
        projectDir: app.projectDir,
        session: name,
        prompt,
        permissionMode: String(getSetting(db, "agents.permissionMode", app.id)),
        allowedCommand: cli,
      });
      return updateRun(db, run.id, { session: started.session, worktree: started.worktree, detail: "Started" });
    }
    const worktree = path.join(worktreesHome(), name);
    fs.mkdirSync(worktreesHome(), { recursive: true });
    const logFile = path.join(runDir, "log.txt");
    const child = startCustom({ command: agent.command ?? "", projectDir: app.projectDir, worktree, branch: `reviewist/${name}`, runDir, promptFile, logFile });
    // While this process lives it hears when the runner ends; how the command ended is in its exit file.
    child.once("exit", () => {
      try {
        const now = getRun(db, run.id);
        if (now && !isEnded(now.state)) updateRun(db, run.id, customEnd(now));
      } catch {
        // The database is closed: the next look at the run decides.
      }
    });
    child.once("error", (err) => {
      try {
        updateRun(db, run.id, { state: "failed", detail: err.message });
      } catch {
        // As above.
      }
    });
    return updateRun(db, run.id, { pid: child.pid, worktree, detail: "Started" });
  } catch (err) {
    updateRun(db, run.id, { state: "failed", detail: (err as Error).message });
    throw new AgentError((err as Error).message);
  }
}

/** How a custom run ended, from its runner's exit file. */
function customEnd(r: Run): Partial<Run> {
  const exit = exitOf(r.runDir);
  if (!exit) return { state: "stopped", detail: "The command isn't running" };
  if (exit.error) return { state: "failed", detail: exit.error };
  if (exit.code === 0) return { state: "finished", detail: lastActivity(tail(path.join(r.runDir, "log.txt"), 4000)) ?? "Finished" };
  return { state: "failed", detail: exit.signal ? `Stopped by ${exit.signal}` : `Stopped with exit code ${exit.code}` };
}

/** Notes all Ready to check or closed: the session did its job. */
function notesDone(app: App, run: Run): boolean {
  return run.notes.every((id) => {
    try {
      const n = findNote(app.projectDir, id, app.abbreviation);
      return !isUnreadable(n) && (n.archived || n.status === "Ready to check" || n.status === "Closed");
    } catch {
      return false;
    }
  });
}

const lastLook = new Map<number, number>();
const lookEveryMs = 4000;

/** Brings the state of unfinished runs up to date. Each run is looked at once every few seconds at most. */
export async function refreshRuns(db: Database, runs: Run[] = listRuns(db, undefined, 50), options: { now?: boolean } = {}): Promise<void> {
  const now = Date.now();
  const due = runs.filter((r) => !isEnded(r.state) && (options.now || now - (lastLook.get(r.id) ?? 0) >= lookEveryMs));
  if (!due.length) return;
  for (const r of due) lastLook.set(r.id, now);
  const apps = new Map(listApps(db).map((a) => [a.id, a]));

  const custom = due.filter((r) => r.agentType === "custom");
  for (const r of custom) {
    if (r.pid && isRunning(r.pid)) {
      const line = lastActivity(tail(path.join(r.runDir, "log.txt"), 4000));
      if (line && line !== r.detail) updateRun(db, r.id, { detail: line });
    } else updateRun(db, r.id, customEnd(r));
  }

  const claude = due.filter((r) => r.agentType === "claude-code" && r.session);
  const byApp = new Map<number, Run[]>();
  for (const r of claude) byApp.set(r.appId, [...(byApp.get(r.appId) ?? []), r]);
  for (const [appId, list] of byApp) {
    const app = apps.get(appId);
    if (!app) continue;
    const states = await claudeSessions(app.projectDir, list.map((r) => r.session as string));
    for (const r of list) {
      let state: RunState | undefined = states?.get(r.session as string)?.state;
      if (state === "finished" || state === "stopped") state = notesDone(app, r) ? "finished" : state;
      if (states && !state) state = notesDone(app, r) ? "finished" : r.state;
      const change: Partial<Run> = {};
      if (state && state !== r.state) change.state = state;
      if (change.state || r.state === "working" || r.state === "waiting") {
        const line = lastActivity(await claudeLog(r.session as string, app.projectDir));
        if (line) change.detail = line;
      }
      if (Object.keys(change).length) updateRun(db, r.id, change);
    }
  }
}

export function runInfo(r: Run, apps: Map<number, App>): RunInfo {
  return {
    id: r.id,
    app: apps.get(r.appId)?.abbreviation ?? "?",
    agent: r.agentName,
    agentType: r.agentType,
    notes: r.notes,
    state: r.state,
    detail: r.detail,
    startedAt: r.startedAt,
    endedAt: r.endedAt,
    canStop: r.state === "working",
    canOpen: r.agentType === "claude-code" && !!r.session && r.state !== "working",
  };
}

export async function agentsData(db: Database): Promise<AgentsData> {
  await refreshRuns(db);
  const apps = listApps(db);
  const byId = new Map(apps.map((a) => [a.id, a]));
  const defaults: AgentsData["defaults"] = { "": defaultAgent(db)?.name };
  for (const a of apps) defaults[a.abbreviation] = defaultAgent(db, a.id)?.name;
  return {
    agents: listAgents(db).map(({ name, type, command }) => ({ name, type, ...(command ? { command } : {}) })),
    defaults,
    runs: listRuns(db).map((r) => runInfo(r, byId)),
  };
}

function runOrThrow(db: Database, id: number): { run: Run; app: App } {
  const run = getRun(db, id);
  const app = run && listApps(db).find((a) => a.id === run.appId);
  if (!run || !app) throw new AgentError(`There's no session ${id}.`);
  return { run, app };
}

export async function stopRun(db: Database, id: number): Promise<Run> {
  const { run, app } = runOrThrow(db, id);
  if (isEnded(run.state)) return run;
  if (run.agentType === "claude-code" && run.session) await stopClaude(run.session, app.projectDir);
  if (run.agentType === "custom" && run.pid && isRunning(run.pid)) await stopTree(run.pid);
  return updateRun(db, id, { state: "stopped", detail: "Stopped by you" });
}

/**
 * Moves a Claude Code session to the desktop app. `claude --resume` refuses a session whose
 * background process is still alive (a finished one can be), so that process is stopped first,
 * which keeps the conversation. If it won't end, the session opens with `claude attach` instead.
 */
export async function openRun(db: Database, id: number): Promise<{ run: Run; opened: boolean; command: string }> {
  const { run, app } = runOrThrow(db, id);
  if (run.agentType !== "claude-code" || !run.session) throw new AgentError("Only Claude Code sessions open in the Claude app.");
  if (run.state === "working") throw new AgentError("It's still working. Stop it first, or wait until it finishes.");
  const target = await resumeTarget(run.session, app.projectDir, run.worktree);
  if (!target) throw new AgentError(`Claude Code didn't list session ${run.session}, so it can't be opened. Run \`claude agents\` on the PC to find it.`);
  let now = run;
  if (target.running) {
    await stopClaude(run.session, app.projectDir);
    if (run.state === "waiting") now = updateRun(db, id, { state: "stopped", detail: "Moved to the Claude app" });
    if (!(await waitForExit(run.session, app.projectDir)) && target.id) return { run: now, ...attachInConsole(target.id, target.cwd) };
  }
  const { opened, command } = openInDesktop(target.sessionId, target.cwd);
  return { run: now, opened, command };
}

export async function runLog(db: Database, id: number): Promise<string> {
  const { run, app } = runOrThrow(db, id);
  if (run.agentType === "claude-code" && run.session) return (await claudeLog(run.session, app.projectDir)).split("\n").slice(-200).join("\n");
  return tail(path.join(run.runDir, "log.txt"));
}
