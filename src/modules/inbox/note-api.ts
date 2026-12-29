/**
 * Reading and changing notes over HTTP, for one app at a time. The full inbox on the PC and
 * the gateway in front of the app both use it; `inApp` applies the app's own limits:
 * that app's notes only; Reply, Close and status changes on open notes; closed notes only read and reopened.
 */
import fs from "node:fs";
import type http from "node:http";
import path from "node:path";
import { HttpError, readJson, sendJson } from "../../core/http.ts";
import {
  addReply,
  closeNote,
  findNote,
  isUnreadable,
  listNotes,
  matchStatus,
  type Note,
  NoteError,
  type NoteStatus,
  parseId,
  reopenNote,
  resolveRef,
  setStatus,
} from "../notes/index.ts";
import { summarize, view } from "./views.ts";

export type AppScope = {
  abbreviation: string;
  /** The main checkout, where the `reviewist/` folder is. */
  projectDir: string;
};

/** Who replies from the inbox and the app's pages. There's no sign-in, so it's the owner's side. */
export const replyName = "Owner";

const maxText = 20_000;
/** Statuses set with a status change. Closed and reopening have their own actions. */
const settable: readonly NoteStatus[] = ["New", "In progress", "Ready to check", "Won't do"];

export const appActions = ["reply", "close", "reopen", "status"] as const;
export const pcActions = appActions;
type Action = (typeof pcActions)[number];

function text(body: unknown, what: string): string {
  const t = (body as { text?: unknown } | null)?.text;
  if (typeof t !== "string" || t.trim() === "") throw new HttpError(400, `${what} needs some text.`);
  if (t.length > maxText) throw new HttpError(400, `${what} can be at most ${maxText} characters.`);
  return t;
}

/** The note `ref` points to in this app. In the app's pages a closed note isn't there. */
export function noteIn(scope: AppScope, ref: string, inApp: boolean): Note {
  const id = resolveRef(ref, scope.abbreviation);
  if (!id) throw new HttpError(404, `There's no note ${ref} in this app.`);
  let n;
  try {
    n = findNote(scope.projectDir, id, scope.abbreviation);
  } catch (err) {
    if (err instanceof NoteError) throw new HttpError(404, err.message);
    throw err;
  }
  if (inApp && n.archived) throw new HttpError(404, `${id} is closed. Reopen it from Archived first.`);
  if (isUnreadable(n)) throw new HttpError(409, `${id} can't be read, so it isn't shown or changed here: ${n.problem}`);
  return n;
}

/** The app's notes as summaries: open ones, and closed ones too on the PC when asked. */
export function summaries(scope: AppScope, options: { includeArchived: boolean }) {
  return listNotes(scope.projectDir, { includeArchived: options.includeArchived })
    .map((n) => summarize(scope.abbreviation, scope.projectDir, n))
    .reverse();
}

function act(scope: AppScope, n: Note, action: Action, body: unknown): Note {
  const by = replyName;
  switch (action) {
    case "reply":
      return addReply(scope.projectDir, n.id, { by, text: text(body, "A reply") });
    case "close":
      return closeNote(scope.projectDir, n.id);
    case "reopen":
      return reopenNote(scope.projectDir, n.id, { by, text: text(body, "Reopening") });
    case "status": {
      const wanted = (body as { status?: unknown } | null)?.status;
      const status = typeof wanted === "string" ? matchStatus(wanted) : undefined;
      if (!status || !settable.includes(status)) throw new HttpError(400, `Set one of ${settable.join(", ")}. Close and Reopen have their own buttons.`);
      return setStatus(scope.projectDir, n.id, status);
    }
  }
}

/** An image request from a page on the same address, or typed into the address bar. */
export function imageFromOwnPage(req: http.IncomingMessage): boolean {
  const site = req.headers["sec-fetch-site"];
  return site === undefined || site === "same-origin" || site === "none";
}

const screenshotName = /^[\w-]+\.(jpe?g|png)$/i;

function sendScreenshot(res: http.ServerResponse, n: Note, added?: string): void {
  // The note's own screenshot, or one added or attached with a reply. Only files the note names.
  const named = (r: Note["replies"][number]) => [r.addition?.screenshot, ...(r.screenshots ?? []).map((s) => s.file)];
  const name = added === undefined ? n.screenshot : n.replies.flatMap(named).find((f) => f === added);
  const file = name && screenshotName.test(name) ? path.join(n.folder, name) : undefined;
  if (!file || !fs.existsSync(file)) throw new HttpError(404, `${n.id} has no screenshot.`);
  res.writeHead(200, {
    "content-type": /png$/i.test(file) ? "image/png" : "image/jpeg",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  fs.createReadStream(file).pipe(res);
}

/**
 * Handles `notes`, `notes/<id>`, `notes/<id>/screenshot[/<file>]` and `notes/<id>/<action>` below a
 * prefix. Resolves false when `rest` isn't one of them. Changes arrive as POST; the caller
 * has already checked that they come from a page on its own address.
 */
export async function handleNotes(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  rest: string,
  scopeFor: (id: string) => AppScope | undefined,
  options: { inApp: boolean; listScope?: () => AppScope; query?: URLSearchParams; onReply?: (id: string) => Promise<void> },
): Promise<boolean> {
  const parts = rest.split("/").map(decodeURIComponent);
  if (parts[0] !== "notes" || parts.length > 4 || (parts.length === 4 && parts[2] !== "screenshot")) return false;
  try {
    if (parts.length === 1) {
      if (!options.listScope) return false;
      if (req.method !== "GET") throw new HttpError(405, "Use GET.");
      return sendJson(res, 200, summaries(options.listScope(), { includeArchived: false })), true;
    }
    const ref = parts[1] as string;
    const abbreviation = parseId(resolveRef(ref) ?? "")?.abbreviation ?? "";
    const scope = scopeFor(abbreviation);
    if (!scope) throw new HttpError(404, `There's no note ${ref}${options.inApp ? " in this app" : ""}.`);
    const what = parts[2];
    // In the app's pages a closed note can be read and reopened, nothing else.
    const archivedOk = !options.inApp || what === undefined || what === "screenshot" || what === "reopen";
    const n = noteIn(scope, ref, !archivedOk);
    if (what === undefined || what === "screenshot") {
      if (req.method !== "GET") throw new HttpError(405, "Use GET.");
      if (what === "screenshot") return sendScreenshot(res, n, parts[3]), true;
      return sendJson(res, 200, view(scope.abbreviation, scope.projectDir, n, { inApp: options.inApp })), true;
    }
    const allowed: readonly string[] = options.inApp ? appActions : pcActions;
    if (!allowed.includes(what)) throw new HttpError(options.inApp && pcActions.includes(what as Action) ? 403 : 404, options.inApp && pcActions.includes(what as Action) ? "That's done in the inbox on the PC." : "Not found");
    if (req.method !== "POST") throw new HttpError(405, "Use POST.");
    const body = what === "close" ? {} : await readJson(req);
    let changed = act(scope, n, what as Action, body);
    // Waited for, so the note comes back with its session already working on the answer.
    if (what === "reply" && options.onReply) {
      await options.onReply(changed.id);
      changed = noteIn(scope, changed.id, false);
    }
    if (options.inApp && changed.archived) return sendJson(res, 200, { id: changed.id, status: "Closed", archived: true }), true;
    return sendJson(res, 200, view(scope.abbreviation, scope.projectDir, changed, { inApp: options.inApp })), true;
  } catch (err) {
    if (err instanceof HttpError) sendJson(res, err.status, { error: err.message });
    else if (err instanceof NoteError) sendJson(res, 400, { error: err.message });
    else throw err;
    return true;
  }
}
