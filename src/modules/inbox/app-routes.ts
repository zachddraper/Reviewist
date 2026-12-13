/**
 * The notes list in the app's own pages, through the gateway. Access limits for the app's
 * address are enforced here: this app's open notes only; Reply, Show me, Close and Reopen.
 * Everything else (other apps, closed notes, status changes, agents, settings, the archive)
 * answers only to the full inbox on the PC.
 */
import type http from "node:http";
import { requestHeader } from "../../core/gateway/index.ts";
import { HttpError } from "../../core/http.ts";
import { type AppScope, handleNotes, imageFromOwnPage, noteIn } from "./note-api.ts";
import { appApi, showKey, showPath } from "./paths.ts";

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

/** Gateway routes for one app's notes, read and changed from its own pages. */
export function appNoteRoutes(scope: AppScope) {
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
    const image = rest.endsWith("/screenshot") && imageFromOwnPage(req);
    if (req.method === "GET" && !image && req.headers[requestHeader] !== "1") {
      res.writeHead(403, { "content-type": "text/plain; charset=utf-8" });
      res.end("Reviewist only answers this to a page on its own address.");
      return true;
    }
    return handleNotes(req, res, rest, scopeFor, { inApp: true, listScope: () => scope });
  };
}
