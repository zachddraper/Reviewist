/**
 * The Live tab's calls on the app's address (v1.1 step 5), below the app's API: the live app's
 * reports, replying (public, which its user sees, or internal), status, and Send to an agent.
 * Every call is held to this app's live source. Reports are the app users' words: data, checked
 * by the package's own checks before anything goes back to the live app.
 */
import type http from "node:http";
import type { Database } from "../../core/db/index.ts";
import { HttpError, readJson, sendJson } from "../../core/http.ts";
import { AgentError, agentsData, answerReport, promptForReports, reportsAsking, sendReports } from "../agents/index.ts";
import { FeedbackError, parseId, parseReply, parseStatus, FeedbackInputError } from "../feedback/index.ts";
import { findAppByAbbreviation } from "../setup/index.ts";
import { liveProblem, liveReader, liveSourceOf, liveSummary, liveView, screenshotOf } from "./live-api.ts";
import { LiveError, sourceLabel } from "./live-source.ts";
import type { AppScope } from "./note-api.ts";
import type { LiveList } from "./types.ts";

/** The list is read again after this long, or after any change from here. */
const listForMs = 10_000;
const lists = new Map<string, { at: number; list: LiveList }>();

export function forgetLiveList(abbreviation: string): void {
  lists.delete(abbreviation);
}

function idsIn(body: unknown): string[] {
  const reports = (body as { reports?: unknown } | null)?.reports;
  if (!Array.isArray(reports) || reports.length === 0 || reports.length > 20) throw new HttpError(400, "Send the report ids as a list.");
  return reports.map((r) => {
    try {
      return parseId(r);
    } catch {
      throw new HttpError(400, "That isn't a report id.");
    }
  });
}

const agentOf = (body: unknown) => {
  const a = (body as { agent?: unknown } | null)?.agent;
  return typeof a === "string" && a.length <= 100 ? a : undefined;
};

/** Handles `live...` below the app's API. Resolves false for anything else. */
export async function handleLive(req: http.IncomingMessage, res: http.ServerResponse, rest: string, scope: AppScope, db: Database): Promise<boolean> {
  const parts = rest.split("/").map(decodeURIComponent);
  if (parts[0] !== "live") return false;
  const must = (method: "GET" | "POST") => {
    if (req.method !== method) throw new HttpError(405, `Use ${method}.`);
  };
  const app = findAppByAbbreviation(db, scope.abbreviation);
  try {
    if (!app) throw new HttpError(404, "This app isn't connected.");
    if (parts.length === 1) {
      must("GET");
      const cached = lists.get(app.abbreviation);
      const fresh = new URL(req.url ?? "/", "http://x").searchParams.has("fresh");
      if (cached && !fresh && Date.now() - cached.at < listForMs) {
        // Needs you changes on the PC, so it's worked out again each time.
        const asking = reportsAsking(db, app.abbreviation);
        return sendJson(res, 200, { ...cached.list, reports: cached.list.reports.map((r) => ({ ...r, needsYou: asking.has(r.id) && r.status !== "Ready to check" && r.status !== "Closed" })) }), true;
      }
      let list: LiveList;
      let source;
      try {
        source = liveSourceOf(db, app);
      } catch (err) {
        return sendJson(res, 200, { reports: [], error: liveProblem(err) } satisfies LiveList), true;
      }
      if (!source) return sendJson(res, 200, { reports: [] } satisfies LiveList), true;
      const shown = { label: sourceLabel(source), kind: source.kind };
      try {
        const reports = await (await liveReader(db, app, source)).api.all();
        const asking = reportsAsking(db, app.abbreviation);
        list = { source: shown, reports: reports.map((r) => liveSummary(r, asking)) };
        lists.set(app.abbreviation, { at: Date.now(), list });
      } catch (err) {
        list = { source: shown, reports: [], error: liveProblem(err) };
      }
      return sendJson(res, 200, list), true;
    }
    if ((parts[1] === "send" || parts[1] === "prompt") && parts.length === 2) {
      must("POST");
      const b = await readJson(req);
      const ids = idsIn(b);
      if (parts[1] === "prompt") return sendJson(res, 200, { prompt: promptForReports(db, app.abbreviation, ids, { agent: agentOf(b) }) }), true;
      const runs = await sendReports(db, app.abbreviation, ids, { agent: agentOf(b) });
      const d = await agentsData(db);
      return sendJson(res, 200, { runs: runs.map((r) => r.id), data: { ...d, runs: d.runs.filter((r) => r.app === app.abbreviation) } }), true;
    }
    let id: string;
    try {
      id = parseId(parts[1]);
    } catch {
      throw new HttpError(404, "Not found");
    }
    const { api } = await liveReader(db, app);
    const view = async (report?: Awaited<ReturnType<typeof api.get>>) => liveView((report ?? (await api.get(id))) as never, reportsAsking(db, app.abbreviation));
    if (parts.length === 2) {
      must("GET");
      return sendJson(res, 200, await view()), true;
    }
    if (parts.length === 3 && parts[2] === "screenshot") {
      must("GET");
      const shot = screenshotOf((await api.get(id)) as never);
      if (!shot.data) throw new HttpError(404, "This report has no kept screenshot.");
      res.writeHead(200, { "content-type": shot.data.type, "cache-control": "private, max-age=300", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'" });
      res.end(shot.data.bytes);
      return true;
    }
    if (parts.length === 3 && parts[2] === "reply") {
      must("POST");
      const b = (await readJson(req)) as Record<string, unknown> | null;
      const input = parseReply({ id, text: b?.text, visibility: b?.visibility });
      if (!input.visibility) throw new HttpError(400, "Say whether the reply is public (its user sees it) or internal.");
      const report = await api.reply(id, input.text, { visibility: input.visibility });
      forgetLiveList(app.abbreviation);
      // An internal reply answers the report's agent when it waits for one, as in a note.
      if (input.visibility === "internal") await answerReport(db, app.abbreviation, id).catch(() => undefined);
      return sendJson(res, 200, await view(report)), true;
    }
    if (parts.length === 3 && parts[2] === "status") {
      must("POST");
      const b = (await readJson(req)) as Record<string, unknown> | null;
      const input = parseStatus({ id, status: b?.status });
      const report = await api.setStatus(id, input.status);
      forgetLiveList(app.abbreviation);
      return sendJson(res, 200, await view(report)), true;
    }
    throw new HttpError(404, "Not found");
  } catch (err) {
    if (err instanceof HttpError) sendJson(res, err.status, { error: err.message });
    else if (err instanceof FeedbackInputError) sendJson(res, err.status, { error: err.message });
    else if (err instanceof AgentError) sendJson(res, 400, { error: err.message });
    else if (err instanceof LiveError || err instanceof FeedbackError) sendJson(res, err instanceof FeedbackError && err.status === 404 ? 404 : 502, { error: liveProblem(err) });
    else throw err;
    return true;
  }
}
