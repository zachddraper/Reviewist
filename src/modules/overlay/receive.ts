/**
 * Receiving a note from the page: check everything it sent, add what only the PC knows, and
 * save it in the app's notes folder. The page can only add notes to its own app.
 */
import type http from "node:http";
import { CaptureError, capture, type LocateContext, parsePageCapture } from "../capture/index.ts";
import { addToNote, createNote, isTag, NoteError, type NoteTag, parseId, resolveRef } from "../notes/index.ts";
import { notesPath } from "./config.ts";

export type ReceiveContext = {
  /** The main checkout, where the `reviewist/` folder is. */
  notesProjectDir: string;
  abbreviation: string;
  /** The checkout serving the app and how to reach its dev server. */
  locate: LocateContext;
};

export type SentNote = {
  /** Made by the page, so a note sent twice is saved once. */
  clientId: string;
  text: string;
  tags: NoteTag[];
  capture: unknown;
  /** Adds this as a new mark on an existing note of this app, instead of a new note. */
  addTo?: string;
};

const maxBody = 14 * 1024 * 1024;
const maxText = 20_000;
const titleLength = 80;
/** Who an addition from the app's pages is by. There's no sign-in, so it's the owner's side. */
const addedBy = "Owner";

export class BadRequest extends Error {
  readonly status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/** A short description from the first line of the note. */
export function titleFrom(text: string): string {
  const first = text.trim().split(/\r?\n/)[0]?.replace(/\s+/g, " ").trim() ?? "";
  if (first.length <= titleLength) return first;
  const cut = first.slice(0, titleLength - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > titleLength / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

export function parseSentNote(value: unknown): SentNote {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new BadRequest("Send a JSON object.");
  const v = value as Record<string, unknown>;
  if (typeof v.clientId !== "string" || !/^[\w-]{8,64}$/.test(v.clientId)) throw new BadRequest("clientId is missing.");
  if (typeof v.text !== "string" || v.text.trim() === "") throw new BadRequest("A note needs some text.");
  if (v.text.length > maxText) throw new BadRequest(`A note can be at most ${maxText} characters.`);
  const tags = v.tags ?? [];
  if (!Array.isArray(tags) || !tags.every(isTag)) throw new BadRequest("tags must be a list of Bug, Idea, Confusing or Wording.");
  if (v.addTo !== undefined && (typeof v.addTo !== "string" || !/^[\w-]{1,32}$/.test(v.addTo))) throw new BadRequest("addTo must be a note ID.");
  return { clientId: v.clientId, text: v.text, tags: [...new Set(tags)], capture: v.capture, ...(v.addTo ? { addTo: v.addTo } : {}) };
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > maxBody) {
        req.destroy();
        reject(new BadRequest("The note is too large.", 413));
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

const reply = (res: http.ServerResponse, status: number, body: unknown) => {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
};

/** The gateway routes for notes sent from the app's pages. */
export function noteRoutes(ctx: ReceiveContext) {
  // Notes already saved, by the page's own ID, so a retry after a lost answer saves nothing new.
  const saved = new Map<string, string>();
  return async (req: http.IncomingMessage, res: http.ServerResponse, path: string): Promise<boolean> => {
    if (path !== notesPath) return false;
    if (req.method !== "POST") {
      res.writeHead(405, { allow: "POST" });
      res.end();
      return true;
    }
    try {
      if (!/^application\/json\b/i.test(req.headers["content-type"] ?? "")) throw new BadRequest("Send the note as JSON.", 415);
      let body: unknown;
      try {
        body = JSON.parse(await readBody(req));
      } catch (err) {
        if (err instanceof BadRequest) throw err;
        throw new BadRequest("The note isn't valid JSON.");
      }
      const sent = parseSentNote(body);
      const already = saved.get(sent.clientId);
      if (already) return reply(res, 200, { id: already }), true;
      let page;
      try {
        page = parsePageCapture(sent.capture);
      } catch (err) {
        if (err instanceof CaptureError) throw new BadRequest(err.message);
        throw err;
      }
      const captured = await capture(page, ctx.locate);
      if (sent.addTo) {
        // Only an open note of this same app.
        const id = resolveRef(sent.addTo, ctx.abbreviation);
        if (!id || parseId(id)?.abbreviation !== ctx.abbreviation) throw new BadRequest(`There's no note ${sent.addTo} in this app.`, 404);
        const f = captured.fields;
        let note;
        try {
          note = addToNote(ctx.notesProjectDir, id, {
            by: addedBy,
            text: sent.text,
            tags: sent.tags,
            addition: { page: f.page, device: f.device, mark: f.mark, codeLocation: f.codeLocation },
            screenshot: Object.values(captured.files)[0],
          }, ctx.abbreviation);
        } catch (err) {
          if (err instanceof NoteError) throw new BadRequest(err.message, /no note/i.test(err.message) ? 404 : 409);
          throw err;
        }
        saved.set(sent.clientId, note.id);
        return reply(res, 200, { id: note.id, added: true }), true;
      }
      const note = createNote(
        ctx.notesProjectDir,
        ctx.abbreviation,
        { title: titleFrom(sent.text), tags: sent.tags, text: sent.text, ...captured.fields },
        captured.files,
      );
      saved.set(sent.clientId, note.id);
      if (saved.size > 1000) saved.delete(saved.keys().next().value as string);
      reply(res, 201, { id: note.id });
    } catch (err) {
      if (err instanceof BadRequest) reply(res, err.status, { error: err.message });
      else reply(res, 500, { error: `The note couldn't be saved: ${(err as Error).message}` });
    }
    return true;
  };
}
