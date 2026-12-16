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
import { findNote, isUnreadable, needsYou, NoteError, parseId, resolveRef } from "../notes/index.ts";
import { getSetting } from "../settings/index.ts";
import { type App, findAppByAbbreviation, listApps } from "../setup/index.ts";
import { attachInConsole, claudeChecks, claudeLog, claudeSessions, lastActivity, openInDesktop, resumeClaude, resumeTarget, sessionName, startClaude, stopClaude } from "./claude-code.ts";
import { exitOf, startCustom, tail } from "./custom.ts";
import { buildLivePrompt, buildPrompt, liveResumePrompt, resumePrompt, reviewistCommand } from "./prompt.ts";
import { createRun, getRun, isEnded, liveIdOf, liveRef, listRuns, type Run, updateRun } from "./runs.ts";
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

/** How many sessions may work at once; 0 means no limit (setting `agents.maxRunning`). */
const maxRunning = (db: Database) => Number(getSetting(db, "agents.maxRunning")) || Infinity;
const active = (db: Database) => listRuns(db, undefined, 500).filter((r) => r.state === "working" || r.state === "waiting").length;

/**
 * Starts one session per chosen note with the named agent, or the default one (the owner,
 * 2026-12-14). Past `agents.maxRunning` sessions at once, the rest wait as Queued and start as
 * others end.
 */
export async function sendNotes(db: Database, refs: readonly string[], options: { agent?: string; app?: string } = {}): Promise<Run[]> {
  const { app, ids } = chooseNotes(db, refs, options.app);
  const agent = options.agent ? findAgent(db, options.agent) : defaultAgent(db, app.id);
  if (!agent) throw new AgentError(options.agent ? `There's no agent called ${options.agent}.` : "Set up an agent first: reviewist agents add Claude --type claude-code");
  await canStart(app, agent);
  const runs: Run[] = [];
  for (const id of ids) {
    const run = createRun(db, { appId: app.id, agentId: agent.id, agentName: agent.name, agentType: agent.type, notes: [id], runDir: "", state: "queued" });
    runs.push(updateRun(db, run.id, { detail: "Waiting for a free session" }));
  }
  await startQueued(db);
  return runs.map((r) => getRun(db, r.id) as Run);
}

/** A report id from a live app's store, as the feedback route takes it. */
const reportIdPattern = /^[A-Za-z0-9_.:-]{1,200}$/;

function chooseReports(db: Database, appAbbreviation: string, reports: readonly string[]): { app: App; ids: string[] } {
  const app = findAppByAbbreviation(db, appAbbreviation);
  if (!app) throw new AgentError(`No connected app uses ${appAbbreviation.toUpperCase()}.`);
  if (reports.length === 0) throw new AgentError("Choose at least one report.");
  if (reports.length > maxNotesPerSend) throw new AgentError(`Send at most ${maxNotesPerSend} reports at once.`);
  const ids = [...new Set(reports.map(String))];
  for (const id of ids) if (!reportIdPattern.test(id)) throw new AgentError(`${id} isn't a report id.`);
  return { app, ids };
}

/**
 * Starts one session per live report (v1.1 step 5), like `sendNotes`. The reports stay in the
 * live app's store; each run names its report as `live:<id>`.
 */
export async function sendReports(db: Database, appAbbreviation: string, reports: readonly string[], options: { agent?: string } = {}): Promise<Run[]> {
  const { app, ids } = chooseReports(db, appAbbreviation, reports);
  const agent = options.agent ? findAgent(db, options.agent) : defaultAgent(db, app.id);
  if (!agent) throw new AgentError(options.agent ? `There's no agent called ${options.agent}.` : "Set up an agent first: reviewist agents add Claude --type claude-code");
  await canStart(app, agent);
  const runs: Run[] = [];
  for (const id of ids) {
    const run = createRun(db, { appId: app.id, agentId: agent.id, agentName: agent.name, agentType: agent.type, notes: [liveRef(id)], runDir: "", state: "queued" });
    runs.push(updateRun(db, run.id, { detail: "Waiting for a free session" }));
  }
  await startQueued(db);
  return runs.map((r) => getRun(db, r.id) as Run);
}

/** Copy prompt for live reports: one prompt for a session already open. */
export function promptForReports(db: Database, appAbbreviation: string, reports: readonly string[], options: { agent?: string } = {}): string {
  const { app, ids } = chooseReports(db, appAbbreviation, reports);
  const by = (options.agent ? findAgent(db, options.agent) : defaultAgent(db, app.id))?.name ?? "Agent";
  return ids.map((report) => buildLivePrompt({ appName: app.name, abbreviation: app.abbreviation, report, by, inWorktree: false })).join("\n\n---\n\n");
}

/**
 * What an agent said on a live report through `reviewist live` (v1.1 step 5): its latest run
 * records whether its last reply asks, and whether the report is done.
 */
export function markReport(db: Database, appAbbreviation: string, reportId: string, change: { asks?: boolean; done?: boolean }): Run | undefined {
  const app = findAppByAbbreviation(db, appAbbreviation);
  const run = app && listRuns(db, app.id, 200).find((r) => r.notes.includes(liveRef(reportId)));
  return run && updateRun(db, run.id, change);
}

/** The latest session for each live report of an app that waits for the developer (Needs you). */
export function reportsAsking(db: Database, appAbbreviation: string): Set<string> {
  const app = findAppByAbbreviation(db, appAbbreviation);
  const out = new Set<string>();
  if (!app) return out;
  const seen = new Set<string>();
  for (const r of listRuns(db, app.id, 500)) {
    const id = r.notes.length === 1 ? liveIdOf(r.notes[0] as string) : undefined;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (r.state === "asking") out.add(id);
  }
  return out;
}

/** Throws AgentError when this agent can't work on this app now. */
async function canStart(app: App, agent: { type: string }): Promise<void> {
  if (!isRepository(app.projectDir)) throw new AgentError(`${app.name} isn't a git repository. Sending needs git, for the session's own worktree.`);
  if (agent.type === "claude-code") {
    const failed = (await claudeChecks(app.projectDir)).find((c) => c.ok === false);
    if (failed) throw new AgentError(`${failed.text}. ${failed.fix ?? ""}`.trim());
  }
}

let starting: Promise<void> | undefined;
let lookAgain = false;
/**
 * Starts queued sessions, oldest first, while fewer than the limit are working. Only one pass runs
 * at a time; a call during a pass makes it look once more, so a run queued meanwhile isn't missed.
 */
export function startQueued(db: Database): Promise<void> {
  lookAgain = true;
  if (starting) return starting;
  const pass = async () => {
    while (lookAgain) {
      lookAgain = false;
      for (;;) {
        if (active(db) >= maxRunning(db)) break;
        const next = listRuns(db, undefined, 500).filter((r) => r.state === "queued").at(-1);
        if (!next) break;
        await launch(db, next).catch(() => undefined);
      }
    }
  };
  // Cleared only after it's stored: a pass with nothing to start finishes without waiting.
  const p = pass().finally(() => {
    if (starting === p) starting = undefined;
  });
  starting = p;
  return p;
}

/** Starts a queued run's session. Marks it Failed, and throws, when it can't start. */
async function launch(db: Database, queued: Run): Promise<Run> {
  const app = listApps(db).find((a) => a.id === queued.appId);
  const agent = queued.agentId === undefined ? undefined : listAgents(db).find((a) => a.id === queued.agentId);
  const fail = (message: string) => {
    updateRun(db, queued.id, { state: "failed", detail: message });
    return new AgentError(message);
  };
  if (!app) throw fail("Its app isn't connected any more.");
  if (!agent) throw fail(`The agent ${queued.agentName} was removed.`);
  try {
    await canStart(app, agent);
  } catch (err) {
    throw fail((err as Error).message);
  }
  const ids = queued.notes;
  const run = updateRun(db, queued.id, { state: "working", detail: "Starting" });
  const runDir = path.join(runsHome(), String(run.id));
  fs.mkdirSync(runDir, { recursive: true });
  const cli = reviewistCommand();
  const promptFile = path.join(runDir, "prompt.md");
  // Only Claude Code sessions can be resumed with the developer's answer, so only they wait for an OK.
  const waitForOk = agent.type === "claude-code" && getSetting(db, "agents.waitForPlanOk", app.id) === true;
  const report = ids.length === 1 ? liveIdOf(ids[0] as string) : undefined;
  const prompt =
    report === undefined
      ? buildPrompt({ appName: app.name, abbreviation: app.abbreviation, notes: ids, by: agent.name, inWorktree: true, cli, waitForOk })
      : buildLivePrompt({ appName: app.name, abbreviation: app.abbreviation, report, by: agent.name, inWorktree: true, cli, waitForOk });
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
        void startQueued(db);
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
    throw fail((err as Error).message);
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
  // A live report's run is done when its agent set the report Ready to check.
  if (run.notes.some((id) => liveIdOf(id) !== undefined)) return run.done;
  return run.notes.every((id) => {
    try {
      const n = findNote(app.projectDir, id, app.abbreviation);
      return !isUnreadable(n) && (n.archived || n.status === "Ready to check" || n.status === "Closed");
    } catch {
      return false;
    }
  });
}

/** A note of the run waits for the developer's answer (its last reply asks). */
function notesAsk(app: App, run: Run): boolean {
  if (run.notes.some((id) => liveIdOf(id) !== undefined)) return run.asks && !run.done;
  return run.notes.some((id) => {
    try {
      const n = findNote(app.projectDir, id, app.abbreviation);
      return !isUnreadable(n) && needsYou(n);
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
  // An Asking run is looked at too: its next turn may have started from another place.
  const due = runs.filter((r) => !isEnded(r.state) && r.state !== "queued" && (options.now || now - (lastLook.get(r.id) ?? 0) >= lookEveryMs));
  if (!due.length) return void (await startQueued(db));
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
      // A turn that ended with a question in the note waits for the developer: Needs you.
      if ((state === "finished" || state === "waiting") && notesAsk(app, r)) state = "asking";
      else if (state === "finished" || state === "stopped") state = notesDone(app, r) ? "finished" : state;
      if (states && !state) state = notesDone(app, r) ? "finished" : notesAsk(app, r) && r.state !== "working" ? "asking" : r.state;
      const change: Partial<Run> = {};
      if (state && state !== r.state) change.state = state;
      if (change.state || r.state === "working" || r.state === "waiting") {
        const line = lastActivity(await claudeLog(r.session as string, app.projectDir));
        if (line) change.detail = line;
      }
      if (Object.keys(change).length) updateRun(db, r.id, change);
      // An answer that came while this turn was still running goes to the session once it ends.
      const queued = answersWaiting.get(r.id);
      if (queued && (state === "asking" || state === "finished")) {
        answersWaiting.delete(r.id);
        await answerItem(db, app.abbreviation, queued, { queued: true });
      } else if (queued && (state === "stopped" || state === "failed")) answersWaiting.delete(r.id);
    }
  }
  await startQueued(db);
}

/** Answers that came while their session's turn was still running, by run: the note or report they answer. */
const answersWaiting = new Map<number, string>();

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
    canStop: r.state === "working" || r.state === "queued" || r.state === "asking",
    canOpen: r.agentType === "claude-code" && !!r.session,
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
  if (run.state === "queued") return updateRun(db, id, { state: "stopped", detail: "Cancelled before it started" });
  if (run.agentType === "claude-code" && run.session) await stopClaude(run.session, app.projectDir);
  if (run.agentType === "custom" && run.pid && isRunning(run.pid)) await stopTree(run.pid);
  const stopped = updateRun(db, id, { state: "stopped", detail: "Stopped by you" });
  await startQueued(db);
  return stopped;
}

/**
 * The developer answered in a note (v1.1 step 4): its latest Claude Code session that's waiting
 * for an answer (Needs you), or ended without finishing the note, resumes with a prompt that
 * says to read the note again. Resolves undefined when no session takes the answer.
 */
export function answerNote(db: Database, appAbbreviation: string, noteId: string): Promise<Run | undefined> {
  return answerItem(db, appAbbreviation, noteId);
}

/** The developer answered on a live report (v1.1 step 5): as `answerNote`, for its session. */
export function answerReport(db: Database, appAbbreviation: string, reportId: string): Promise<Run | undefined> {
  return answerItem(db, appAbbreviation, liveRef(reportId));
}

async function answerItem(db: Database, appAbbreviation: string, ref: string, options: { queued?: boolean } = {}): Promise<Run | undefined> {
  const app = findAppByAbbreviation(db, appAbbreviation);
  if (!app) return undefined;
  const report = liveIdOf(ref);
  const latest = listRuns(db, app.id, 200).find((r) => r.notes.includes(ref));
  if (!latest || latest.agentType !== "claude-code" || !latest.session) return undefined;
  if (!options.queued && latest.state !== "asking" && latest.state !== "finished") {
    await refreshRuns(db, [latest], { now: true });
  }
  const run = getRun(db, latest.id) as Run;
  // The session is still in its turn (it may have just posted its question): the answer waits
  // and goes to it once the turn ends, since Claude Code can't take it mid-turn.
  if (!options.queued && (run.state === "working" || run.state === "waiting")) {
    answersWaiting.set(run.id, ref);
    return undefined;
  }
  if (!options.queued && run.state !== "asking" && !(run.state === "finished" && !notesDone(app, run))) return undefined;
  if (resuming.has(run.id)) return undefined;
  resuming.add(run.id);
  try {
    const target = await resumeTarget(run.session as string, app.projectDir, run.worktree);
    if (!target) return updateRun(db, run.id, { state: "failed", detail: "Claude Code didn't list the session, so it can't take your answer." });
    const cli = reviewistCommand();
    try {
      // Claude Code can't take a message into a background session from outside: a session whose
      // turn ended keeps its process alive, and resuming it then only starts a copy. Stopping it
      // keeps the conversation, and the resume continues that same session with the answer.
      if (target.running) await stopClaude(run.session as string, app.projectDir, target.id);
      await resumeClaude({
        cwd: target.cwd,
        sessionId: target.sessionId,
        prompt:
          report === undefined
            ? resumePrompt({ abbreviation: app.abbreviation, note: ref, by: run.agentName, cli })
            : liveResumePrompt({ abbreviation: app.abbreviation, report, by: run.agentName, cli }),
      });
    } catch (err) {
      return updateRun(db, run.id, { state: "failed", detail: (err as Error).message });
    }
    lastLook.set(run.id, Date.now());
    return updateRun(db, run.id, { state: "working", detail: "Reading your answer", asks: false });
  } finally {
    resuming.delete(run.id);
  }
}

/** Runs being resumed now, so two quick replies start one turn. */
const resuming = new Set<number>();

/** Starts queued sessions when there's room; for a running Reviewist to call every few seconds. */
export async function followQueue(db: Database): Promise<void> {
  if (listRuns(db, undefined, 500).some((r) => r.state === "queued")) await refreshRuns(db);
  // Sessions holding an answer for when their turn ends are followed even with no inbox open.
  const waiting = [...answersWaiting.keys()].map((id) => getRun(db, id)).filter((r): r is Run => !!r && !isEnded(r.state));
  if (waiting.length) await refreshRuns(db, waiting);
}

/**
 * Opens a Claude Code session to watch or continue it, without stopping it. While its background
 * process is alive (working, waiting, or done but not yet ended) that's `claude attach`, in a
 * console; once the process has ended, `claude --desktop --resume` opens it in the Claude app.
 */
export async function openRun(db: Database, id: number): Promise<{ run: Run; opened: boolean; command: string }> {
  const { run, app } = runOrThrow(db, id);
  if (run.agentType !== "claude-code" || !run.session) throw new AgentError("Only Claude Code sessions open in Claude.");
  const target = await resumeTarget(run.session, app.projectDir, run.worktree);
  if (target?.running || (!target && !isEnded(run.state))) return { run, ...attachInConsole(target?.id ?? run.session, target?.cwd ?? app.projectDir) };
  if (!target) throw new AgentError(`Claude Code didn't list session ${run.session}, so it can't be opened. Run \`claude agents\` on the PC to find it.`);
  return { run, ...openInDesktop(target.sessionId, target.cwd) };
}

export async function runLog(db: Database, id: number): Promise<string> {
  const { run, app } = runOrThrow(db, id);
  if (run.agentType === "claude-code" && run.session) return (await claudeLog(run.session, app.projectDir)).split("\n").slice(-200).join("\n");
  return tail(path.join(run.runDir, "log.txt"));
}
