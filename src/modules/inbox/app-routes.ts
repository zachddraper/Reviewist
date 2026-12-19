/**
 * The notes list in the app's own pages, through the gateway. Access limits for the app's
 * address are enforced here: this app's notes only; Reply, Show me and Close on open notes;
 * closed notes (Archived) can be read and reopened.
 * Since decision 0017 the panel also changes status, sends to agents and makes GitHub issues for
 * this app's notes (app-extras.ts), and since decision 0018 it shows a release on offer. Other
 * apps, setting up agents, settings, installing updates and clearing the archive are commands on
 * the PC, never answered here.
 */
import type http from "node:http";
import type { Database } from "../../core/db/index.ts";
import { requestHeader } from "../../core/gateway/index.ts";
import { HttpError, readJson, sendJson } from "../../core/http.ts";
import { isUnreadable, listNotes, needsYou, parseId, shownStatus } from "../notes/index.ts";
import { answerNote, reportsAsking } from "../agents/index.ts";
import { handleAppExtras } from "./app-extras.ts";
import { handleLive } from "./live-routes.ts";
import { type AppScope, handleNotes, imageFromOwnPage, noteIn, summaries } from "./note-api.ts";
import { appApi, showKey, showPath } from "./paths.ts";
import type { UpdateState } from "../updates/index.ts";
import type { LocateContext } from "../capture/index.ts";
import { findAppByAbbreviation } from "../setup/index.ts";
import { getSetting, setSetting } from "../settings/index.ts";
import { isWorkspace, type Workspace } from "./shared.ts";
import type { BadgeData } from "./types.ts";

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
/** JSON that can sit inside a script element. */
const scriptJson = (v: unknown) => JSON.stringify(v).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");

/** A path on this same address, never another site. */
export function samePagePath(page: string | undefined): string {
  if (!page || !page.startsWith("/") || page.startsWith("//") || page.startsWith("/\\") || [...page].some((c) => c.charCodeAt(0) < 32)) return "/";
  return page;
}

/**
 * The page behind Show me: it leaves the note's ID for the overlay in this tab, then opens the
 * page the note was made on. The address bar ends up on that page, unchanged.
 */
function showPage(res: http.ServerResponse, scope: AppScope, ref: string): void {
  const html = (status: number, body: string) => {
    res.writeHead(status, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(`<!doctype html><meta charset="utf-8"><title>Reviewist</title>${body}`);
  };
  let n;
  try {
    n = noteIn(scope, ref, true);
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    return html(err.status, `<p style="font:16px system-ui;margin:2rem">${escapeHtml(err.message)}</p>`);
  }
  html(
    200,
    `<script>try{sessionStorage.setItem(${scriptJson(showKey)},${scriptJson(n.id)})}catch(e){}location.replace(${scriptJson(samePagePath(n.page))});</script>`,
  );
}

/** The highest note number used in a project, closed notes included. 0 when there are none. */
export function lastNoteNumber(projectDir: string): number {
  return Math.max(0, ...listNotes(projectDir, { includeArchived: true }).map((n) => parseId(n.id)?.number ?? 0));
}

/**
 * What the button shows: how many open notes were made since the dev server last started, and
 * each open note's status and reply count, so the page can tell when one changes.
 */
export function badgeData(scope: AppScope, sessionAfter: number, workspace: Workspace = "dev"): BadgeData {
  const open = listNotes(scope.projectDir).filter((n) => !n.archived);
  return {
    workspace,
    session: open.filter((n) => (parseId(n.id)?.number ?? 0) > sessionAfter).length,
    notes: open.map((n) => (isUnreadable(n) ? { id: n.id, status: "", replies: 0 } : { id: n.id, status: shownStatus(n), replies: n.replies.length })),
    needsYou: open.filter((n) => !isUnreadable(n) && needsYou(n)).length,
  };
}

/** The window the panel was last on for this app (`panel.lastWindow`), so the badge can show it. */
function windowOf(db: Database, scope: AppScope): Workspace {
  const app = findAppByAbbreviation(db, scope.abbreviation);
  const w = app ? getSetting(db, "panel.lastWindow", app.id) : undefined;
  return isWorkspace(w) ? w : "dev";
}

/**
 * Gateway routes for one app's notes, read and changed from its own pages. `sessionAfter` gives
 * the highest note number when the dev server last started: newer notes count on the button.
 */
export function appNoteRoutes(
  scope: AppScope,
  options: { sessionAfter?: () => number; db?: Database; updates?: () => Promise<UpdateState>; locate?: LocateContext } = {},
) {
  const scopeFor = (abbreviation: string) => (abbreviation === scope.abbreviation ? scope : undefined);
  return async (req: http.IncomingMessage, res: http.ServerResponse, path: string): Promise<boolean> => {
    if (path.startsWith(showPath) && req.method === "GET") {
      showPage(res, scope, decodeURIComponent(path.slice(showPath.length)));
      return true;
    }
    if (!path.startsWith(appApi)) return false;
    const rest = path.slice(appApi.length);
    // Reading notes also needs Reviewist's header, so only a page on this address can ask.
    // Screenshots are shown as images, which can't send it.
    const image = /\/screenshot(\/[\w.-]+)?$/.test(rest) && imageFromOwnPage(req);
    if (req.method === "GET" && !image && req.headers[requestHeader] !== "1") {
      res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
      res.end("Reviewist only answers this to a page on its own address.");
      return true;
    }
    if (rest === "archived") {
      if (req.method !== "GET") return sendJson(res, 405, { error: "Use GET." }), true;
      return sendJson(res, 200, summaries(scope, { includeArchived: true }).filter((n) => n.archived)), true;
    }
    if (rest === "badge") {
      if (req.method !== "GET") return sendJson(res, 405, { error: "Use GET." }), true;
      const badge = badgeData(scope, options.sessionAfter?.() ?? 0, options.db ? windowOf(options.db, scope) : "dev");
      // A live report whose agent waits for the developer counts too (v1.1 step 5).
      if (options.db) badge.needsYou += reportsAsking(options.db, scope.abbreviation).size;
      return sendJson(res, 200, badge), true;
    }
    // The panel's window (decision 0036): remembered per app, so it opens there and the badge shows it.
    if (rest === "window") {
      if (req.method !== "POST") return sendJson(res, 405, { error: "Use POST." }), true;
      const app = options.db && findAppByAbbreviation(options.db, scope.abbreviation);
      if (!options.db || !app) return sendJson(res, 404, { error: "This app isn't connected." }), true;
      const w = ((await readJson(req, 200)) as { window?: unknown } | null)?.window;
      if (!isWorkspace(w)) return sendJson(res, 400, { error: "The window is dev or live." }), true;
      setSetting(options.db, "panel.lastWindow", w, { appId: app.id });
      return sendJson(res, 200, { window: w }), true;
    }
    if (rest === "updates") {
      if (req.method !== "GET") return sendJson(res, 405, { error: "Use GET." }), true;
      if (!options.updates) return sendJson(res, 404, { error: "Updates aren't available here." }), true;
      // Read only: what's on offer. Installing, skipping and checking are `reviewist update` on the PC.
      const { current, install, available } = await options.updates();
      return sendJson(res, 200, { current, install, available }), true;
    }
    if (options.db && (await handleAppExtras(req, res, rest, scope, options.db))) return true;
    // The live app's reports, read through its feedback route (v1.1 step 5).
    if (options.db && (await handleLive(req, res, rest, scope, options.db, { locate: options.locate }))) return true;
    // A reply to a note whose session waits for an answer resumes that session (v1.1 step 4).
    const db = options.db;
    const onReply = db ? (id: string) => answerNote(db, scope.abbreviation, id).then(() => undefined, () => undefined) : undefined;
    return handleNotes(req, res, rest, scopeFor, { inApp: true, listScope: () => scope, onReply });
  };
}
