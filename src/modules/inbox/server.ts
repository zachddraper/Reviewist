/**
 * The full inbox: every connected app's notes, on its own port on the PC. It listens on the
 * PC's loopback address only and answers only to a page on that same address, so a phone,
 * another computer, or a web page open in the PC's browser can't reach it.
 */
import http from "node:http";
import net from "node:net";
import type { Database } from "../../core/db/index.ts";
import { requestHeader } from "../../core/gateway/index.ts";
import { HttpError, readJson, sendJson } from "../../core/http.ts";
import { handleAgents } from "../agents/index.ts";
import { handleIssues } from "../github-issues/index.ts";
import { archiveCount, clearArchive, NoteError } from "../notes/index.ts";
import { bundleReader } from "../overlay/index.ts";
import { type App, findAppByAbbreviation, listApps } from "../setup/index.ts";
import { handleUpdates, type UpdatesApi } from "../updates/index.ts";
import { type AppScope, handleNotes, imageFromOwnPage, summaries } from "./note-api.ts";
import { inboxPage } from "./page.ts";
import { showPath } from "./paths.ts";
import type { InboxData } from "./types.ts";

/** The built inbox page script. `npm run build` writes it next to this module. */
export const pageBundleUrl = new URL("./inbox.page.js", import.meta.url);

export type Inbox = { port: number; url: string; close(): Promise<void> };

const scopeOf = (a: App): AppScope => ({ abbreviation: a.abbreviation, projectDir: a.projectDir });

function answers(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.connect({ host: "127.0.0.1", port });
    s.setTimeout(500);
    s.once("connect", () => (s.destroy(), resolve(true)));
    s.once("timeout", () => (s.destroy(), resolve(false)));
    s.once("error", () => resolve(false));
  });
}

export async function inboxData(db: Database, options: { includeArchived: boolean }): Promise<InboxData> {
  const apps = listApps(db);
  const states = await Promise.all(apps.map((a) => (a.port ? answers(a.port) : Promise.resolve(false))));
  return {
    apps: apps.map((a, i) => ({
      abbreviation: a.abbreviation,
      name: a.name,
      running: states[i] === true,
      showUrl: a.port ? `http://localhost:${a.port}${showPath}` : undefined,
      archived: archiveCount(a.projectDir),
    })),
    notes: apps.flatMap((a) => summaries(scopeOf(a), options)),
  };
}

/** Hosts a page on this PC uses for the inbox. Anything else is refused, which also stops DNS rebinding. */
const ownHosts = (port: number) => new Set([`localhost:${port}`, `127.0.0.1:${port}`, `[::1]:${port}`]);

export function startInbox(options: { db: Database; port: number; host?: string; updates?: UpdatesApi }): Promise<Inbox> {
  const { db } = options;
  const loadPage = bundleReader(pageBundleUrl);
  let hosts = ownHosts(options.port);

  const fromOwnPage = (req: http.IncomingMessage) => {
    if (req.headers[requestHeader] !== "1") return false;
    const origin = req.headers.origin;
    return origin === undefined || hosts.has(origin.replace(/^http:\/\//, ""));
  };

  async function route(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    const url = new URL(req.url ?? "/", "http://localhost");
    const path = url.pathname;
    if (!hosts.has(req.headers.host ?? "")) throw new HttpError(421, "The inbox answers only on this PC, at localhost.");
    if (req.method === "GET" && path === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-frame-options": "DENY" });
      return void res.end(inboxPage());
    }
    if (req.method === "GET" && path === "/inbox.js") {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8", "cache-control": "no-store" });
      return void res.end(loadPage());
    }
    if (!path.startsWith("/api/")) throw new HttpError(404, "Not found");
    const rest = path.slice("/api/".length);
    // Every API call carries Reviewist's header, which a page on another site can't send unasked.
    // Screenshots are shown as images, which can't send it; the browser says where those come from.
    const image = req.method === "GET" && /\/screenshot(\/[\w.-]+)?$/.test(rest) && imageFromOwnPage(req);
    if (!image && !fromOwnPage(req)) throw new HttpError(403, "The inbox only answers its own page.");
    if (rest === "inbox" && req.method === "GET") {
      return sendJson(res, 200, await inboxData(db, { includeArchived: url.searchParams.get("closed") === "1" }));
    }
    if (await handleAgents(req, res, rest, db, url.searchParams)) return;
    if (await handleIssues(req, res, rest, db)) return;
    if (await handleUpdates(req, res, rest, options.updates)) return;
    const clear = /^apps\/([A-Za-z0-9]+)\/clear-archive$/.exec(rest);
    if (clear) {
      if (req.method !== "POST") throw new HttpError(405, "Use POST.");
      const app = findAppByAbbreviation(db, clear[1] as string);
      if (!app) throw new HttpError(404, "There's no such app.");
      const count = (await readJson(req) as { count?: unknown } | null)?.count;
      if (typeof count !== "number" || !Number.isInteger(count) || count < 0) throw new HttpError(400, "Confirm how many notes to delete.");
      try {
        return sendJson(res, 200, { deleted: clearArchive(app.projectDir, count) });
      } catch (err) {
        if (err instanceof NoteError) throw new HttpError(409, err.message);
        throw err;
      }
    }
    const scopeFor = (abbreviation: string) => {
      const app = abbreviation ? findAppByAbbreviation(db, abbreviation) : undefined;
      return app && scopeOf(app);
    };
    if (await handleNotes(req, res, rest, scopeFor, { inApp: false })) return;
    throw new HttpError(404, "Not found");
  }

  const server = http.createServer((req, res) => {
    route(req, res).catch((err: Error) => {
      if (res.headersSent) return void res.destroy(err);
      req.resume();
      if (err instanceof HttpError) sendJson(res, err.status, { error: err.message });
      else sendJson(res, 500, { error: err.message });
    });
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, options.host ?? "127.0.0.1", () => {
      server.off("error", reject);
      const port = (server.address() as net.AddressInfo).port;
      hosts = ownHosts(port);
      resolve({
        port,
        url: `http://localhost:${port}/`,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done());
            server.closeAllConnections();
          }),
      });
    });
  });
}
