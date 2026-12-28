/** The record of each time notes were sent to an agent. */
import type { Database } from "../../core/db/index.ts";
import type { AgentType, RunState } from "./types.ts";

export type Run = {
  id: number;
  appId: number;
  agentId?: number;
  agentName: string;
  agentType: AgentType;
  notes: string[];
  session?: string;
  pid?: number;
  worktree?: string;
  runDir: string;
  state: RunState;
  detail?: string;
  startedAt: string;
  endedAt?: string;
};

type Row = {
  id: number;
  app_id: number;
  agent_id: number | null;
  agent_name: string;
  agent_type: AgentType;
  notes: string;
  session: string | null;
  pid: number | null;
  worktree: string | null;
  run_dir: string;
  state: RunState;
  detail: string | null;
  started_at: string;
  ended_at: string | null;
};

const toRun = (r: Row): Run => ({
  id: r.id,
  appId: r.app_id,
  agentId: r.agent_id ?? undefined,
  agentName: r.agent_name,
  agentType: r.agent_type,
  notes: JSON.parse(r.notes) as string[],
  session: r.session ?? undefined,
  pid: r.pid ?? undefined,
  worktree: r.worktree ?? undefined,
  runDir: r.run_dir,
  state: r.state,
  detail: r.detail ?? undefined,
  startedAt: r.started_at,
  endedAt: r.ended_at ?? undefined,
});

export function createRun(db: Database, run: Pick<Run, "appId" | "agentId" | "agentName" | "agentType" | "notes" | "runDir"> & { state?: RunState }): Run {
  const result = db
    .prepare("INSERT INTO agent_runs (app_id, agent_id, agent_name, agent_type, notes, run_dir, state, started_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
    .run(run.appId, run.agentId ?? null, run.agentName, run.agentType, JSON.stringify(run.notes), run.runDir, run.state ?? "working", new Date().toISOString());
  return getRun(db, Number(result.lastInsertRowid)) as Run;
}

export function getRun(db: Database, id: number): Run | undefined {
  const row = db.prepare("SELECT * FROM agent_runs WHERE id = ?").get(id) as Row | undefined;
  return row && toRun(row);
}

const notesOnly = `notes NOT LIKE '%"live:%'`;

/**
 * Runs, newest first; for one app when asked. Sessions started on a live app's report, before
 * the Live window was removed (decision 0038), name it as `live:<id>` and are left out.
 */
export function listRuns(db: Database, appId?: number, limit = 200): Run[] {
  const rows = (appId === undefined
    ? db.prepare(`SELECT * FROM agent_runs WHERE ${notesOnly} ORDER BY id DESC LIMIT ?`).all(limit)
    : db.prepare(`SELECT * FROM agent_runs WHERE app_id = ? AND ${notesOnly} ORDER BY id DESC LIMIT ?`).all(appId, limit)) as Row[];
  return rows.map(toRun);
}

const ended = (s: RunState) => s === "finished" || s === "failed" || s === "stopped";

export function updateRun(db: Database, id: number, change: Partial<Pick<Run, "session" | "pid" | "worktree" | "state" | "detail" | "runDir">>): Run {
  const now = getRun(db, id);
  if (!now) throw new Error(`There's no run ${id}.`);
  const next = { ...now, ...change };
  const endedAt = ended(next.state) ? (now.endedAt ?? new Date().toISOString()) : null;
  db.prepare("UPDATE agent_runs SET session = ?, pid = ?, worktree = ?, state = ?, detail = ?, run_dir = ?, ended_at = ? WHERE id = ?").run(
    next.session ?? null,
    next.pid ?? null,
    next.worktree ?? null,
    next.state,
    next.detail === undefined ? null : next.detail.slice(0, 300),
    next.runDir,
    endedAt,
    id,
  );
  return getRun(db, id) as Run;
}

export const isEnded = ended;
