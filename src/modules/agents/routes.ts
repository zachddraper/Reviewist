/**
 * The agents API of the full inbox, on the PC only. The inbox server has already checked that
 * the request comes from its own page on this PC; the app's address never reaches this.
 *
 *   GET  agents                      agents, defaults and sessions
 *   POST agents                      { name, type, command?, makeDefault? } adds one
 *   POST agents/<name>/remove        removes one
 *   POST agents/<name>/default       { app? } makes it the default, for one app or the PC
 *   GET  agents/check?app=FB         Claude Code's checks
 *   POST agents/prompt               { notes, agent? } the prompt, for Copy prompt
 *   POST agents/send                 { notes, agent? } starts a session
 *   GET  agents/runs/<id>/log        the session's recent output
 *   POST agents/runs/<id>/stop       stops it
 *   POST agents/runs/<id>/open       moves it to the Claude app
 */
import type http from "node:http";
import type { Database } from "../../core/db/index.ts";
import { HttpError, readJson, sendJson } from "../../core/http.ts";
import { findAppByAbbreviation } from "../setup/index.ts";
import { agentsData, checksFor, openRun, promptFor, runLog, sendNotes, stopRun } from "./service.ts";
import { addAgent, AgentError, removeAgent, setDefaultAgent } from "./store.ts";

type Body = { name?: unknown; type?: unknown; command?: unknown; makeDefault?: unknown; app?: unknown; notes?: unknown; agent?: unknown };

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : undefined);

function notesOf(body: Body): string[] {
  if (!Array.isArray(body.notes) || !body.notes.every((n) => typeof n === "string" && n.length <= 20)) throw new HttpError(400, "Send the note IDs as a list.");
  return body.notes as string[];
}

/** Handles `agents...` below the inbox's /api/. Resolves false when `rest` isn't one of them. */
export async function handleAgents(req: http.IncomingMessage, res: http.ServerResponse, rest: string, db: Database, query: URLSearchParams): Promise<boolean> {
  const parts = rest.split("/").map(decodeURIComponent);
  if (parts[0] !== "agents") return false;
  const post = req.method === "POST";
  const body = async () => ((await readJson(req)) ?? {}) as Body;
  const must = (method: "GET" | "POST") => {
    if (req.method !== method) throw new HttpError(405, `Use ${method}.`);
  };
  try {
    if (parts.length === 1) {
      if (!post) return sendJson(res, 200, await agentsData(db)), true;
      const b = await body();
      const a = addAgent(db, b);
      if (b.makeDefault === true) setDefaultAgent(db, a.name);
      return sendJson(res, 200, await agentsData(db)), true;
    }
    const [, what, id, action] = parts;
    if (what === "check" && parts.length === 2) {
      must("GET");
      return sendJson(res, 200, { checks: await checksFor(db, query.get("app") ?? undefined) }), true;
    }
    if (what === "prompt" && parts.length === 2) {
      must("POST");
      const b = await body();
      return sendJson(res, 200, { prompt: promptFor(db, notesOf(b), { agent: str(b.agent) }) }), true;
    }
    if (what === "send" && parts.length === 2) {
      must("POST");
      const b = await body();
      const run = await sendNotes(db, notesOf(b), { agent: str(b.agent) });
      return sendJson(res, 200, { run: run.id, data: await agentsData(db) }), true;
    }
    if (what === "runs" && id && /^\d{1,9}$/.test(id) && parts.length === 4) {
      const n = Number(id);
      if (action === "log") {
        must("GET");
        return sendJson(res, 200, { log: await runLog(db, n) }), true;
      }
      if (action === "stop") {
        must("POST");
        await stopRun(db, n);
        return sendJson(res, 200, await agentsData(db)), true;
      }
      if (action === "open") {
        must("POST");
        const r = await openRun(db, n);
        return sendJson(res, 200, { opened: r.opened, command: r.command, data: await agentsData(db) }), true;
      }
    }
    if (what && parts.length === 3 && (id === "remove" || id === "default")) {
      must("POST");
      if (id === "remove") removeAgent(db, what);
      else {
        const app = str((await body()).app);
        const found = app ? findAppByAbbreviation(db, app) : undefined;
        if (app && !found) throw new HttpError(404, `No connected app uses ${app}.`);
        setDefaultAgent(db, what, found?.id);
      }
      return sendJson(res, 200, await agentsData(db)), true;
    }
    throw new HttpError(404, "Not found");
  } catch (err) {
    if (err instanceof HttpError) sendJson(res, err.status, { error: err.message });
    else if (err instanceof AgentError) sendJson(res, 400, { error: err.message });
    else throw err;
    return true;
  }
}
