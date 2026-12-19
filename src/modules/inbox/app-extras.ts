/**
 * The full inbox's other actions on the app's address, for the notes panel (decision 0017): sending
 * this app's notes to an agent, Copy prompt, following and stopping those sessions, and GitHub
 * issues. Every call is held to this app's notes and its own sessions. Setting up agents, other
 * apps, settings and clearing the archive still answer only on the PC.
 */
import type http from "node:http";
import type { Database } from "../../core/db/index.ts";
import { HttpError, readJson, sendJson } from "../../core/http.ts";
import { AgentError, type AgentsData, agentsData, getRun, maxNotesPerSend, openRun, promptFor, runLog, sendNotes, stopRun } from "../agents/index.ts";
import { handleIssues, issuePreview } from "../github-issues/index.ts";
import { parseId, resolveRef } from "../notes/index.ts";
import type { AppScope } from "./note-api.ts";
import { findAppByAbbreviation } from "../setup/index.ts";
import { workspaceOfRef } from "./shared.ts";

/** The note IDs in a request body, each one this app's. */
function notesIn(scope: AppScope, body: unknown): string[] {
  const notes = (body as { notes?: unknown } | null)?.notes;
  if (!Array.isArray(notes) || notes.length === 0 || notes.length > maxNotesPerSend || !notes.every((n) => typeof n === "string" && n.length <= 20)) {
    throw new HttpError(400, "Send the note IDs as a list.");
  }
  return notes.map((ref: string) => {
    const id = resolveRef(ref, scope.abbreviation);
    if (!id || parseId(id)?.abbreviation !== scope.abbreviation) throw new HttpError(404, `There's no note ${ref} in this app.`);
    return id;
  });
}

const agentOf = (body: unknown) => {
  const a = (body as { agent?: unknown } | null)?.agent;
  return typeof a === "string" && a.length <= 100 ? a : undefined;
};

/** The agents, and only this app's sessions and default. */
async function dataFor(db: Database, scope: AppScope): Promise<AgentsData> {
  const d = await agentsData(db);
  return {
    agents: d.agents,
    defaults: { "": d.defaults[""], [scope.abbreviation]: d.defaults[scope.abbreviation] },
    runs: d.runs.filter((r) => r.app === scope.abbreviation),
  };
}

/**
 * A session started for this app's notes, or for its live records (`live:<id>`, decision 0036), or
 * a 404. A live record carries no app in its ref, so the session's own app is held to this one.
 */
function runOf(db: Database, scope: AppScope, id: string) {
  const run = /^\d{1,9}$/.test(id) ? getRun(db, Number(id)) : undefined;
  const app = findAppByAbbreviation(db, scope.abbreviation);
  const ours = (ref: string) => (workspaceOfRef(ref) === "live" ? run?.appId === app?.id : parseId(ref)?.abbreviation === scope.abbreviation);
  if (!run || !app || run.appId !== app.id || !run.notes.every(ours)) throw new HttpError(404, "There's no such session for this app.");
  return run;
}

/** Handles `agents...` and `issues/<id>` below the app's API. Resolves false for anything else. */
export async function handleAppExtras(req: http.IncomingMessage, res: http.ServerResponse, rest: string, scope: AppScope, db: Database): Promise<boolean> {
  const parts = rest.split("/").map(decodeURIComponent);
  if (parts[0] !== "agents" && parts[0] !== "issues") return false;
  const must = (method: "GET" | "POST") => {
    if (req.method !== method) throw new HttpError(405, `Use ${method}.`);
  };
  try {
    if (parts[0] === "issues") {
      const ref = parts[1];
      if (parts.length !== 2 || !ref) throw new HttpError(404, "Not found");
      const id = resolveRef(ref, scope.abbreviation);
      if (!id || parseId(id)?.abbreviation !== scope.abbreviation) throw new HttpError(404, `There's no note ${ref} in this app.`);
      if (req.method === "GET") return sendJson(res, 200, await issuePreview(db, id)), true;
      return await handleIssues(req, res, `issues/${id}`, db);
    }
    const [, what, id, action] = parts;
    if (parts.length === 1) {
      must("GET");
      return sendJson(res, 200, await dataFor(db, scope)), true;
    }
    if (what === "prompt" && parts.length === 2) {
      must("POST");
      const b = await readJson(req);
      return sendJson(res, 200, { prompt: promptFor(db, notesIn(scope, b), { agent: agentOf(b), app: scope.abbreviation }) }), true;
    }
    if (what === "send" && parts.length === 2) {
      must("POST");
      const b = await readJson(req);
      const runs = await sendNotes(db, notesIn(scope, b), { agent: agentOf(b), app: scope.abbreviation });
      return sendJson(res, 200, { runs: runs.map((r) => r.id), data: await dataFor(db, scope) }), true;
    }
    if (what === "runs" && id && parts.length === 4) {
      const run = runOf(db, scope, id);
      if (action === "log") {
        must("GET");
        return sendJson(res, 200, { log: await runLog(db, run.id) }), true;
      }
      if (action === "stop") {
        must("POST");
        await stopRun(db, run.id);
        return sendJson(res, 200, await dataFor(db, scope)), true;
      }
      if (action === "open") {
        must("POST");
        const r = await openRun(db, run.id);
        return sendJson(res, 200, { opened: r.opened, command: r.command, data: await dataFor(db, scope) }), true;
      }
    }
    throw new HttpError(404, "Not found");
  } catch (err) {
    if (err instanceof HttpError) sendJson(res, err.status, { error: err.message });
    else if (err instanceof AgentError) sendJson(res, 400, { error: err.message });
    else throw err;
    return true;
  }
}
