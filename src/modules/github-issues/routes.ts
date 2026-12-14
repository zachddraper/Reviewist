/**
 * The GitHub issues API, called by the notes panel's routes (inbox/app-extras.ts), which have already
 * checked that the request comes from the app's own page and that the note is that app's.
 * Nothing is posted until the person presses Create in the preview.
 *
 *   GET  issues/<note>   the suggested title and body, the repository and whether gh is ready
 *   POST issues/<note>   { title, body } posts it with gh and links the note to it; without
 *                        gh, answers with GitHub's filled-in new issue page to open instead
 */
import type http from "node:http";
import type { Database } from "../../core/db/index.ts";
import { HttpError, readJson, sendJson } from "../../core/http.ts";
import { findNote, isUnreadable, type Note, NoteError, parseId, setIssue } from "../notes/index.ts";
import { findAppByAbbreviation } from "../setup/index.ts";
import { issueBody, issueTitle, newIssueUrl } from "./body.ts";
import { createWithGh, GhError, ghState } from "./gh.ts";
import { githubRepo } from "./repo.ts";
import type { IssuePreview } from "./types.ts";

const maxTitle = 256;
const maxBody = 60_000;

function noteFor(db: Database, ref: string): { note: Note; projectDir: string } {
  const id = parseId(ref);
  const app = id ? findAppByAbbreviation(db, id.abbreviation) : undefined;
  if (!app) throw new HttpError(404, `There's no note ${ref}.`);
  let note;
  try {
    note = findNote(app.projectDir, ref, app.abbreviation);
  } catch (err) {
    if (err instanceof NoteError) throw new HttpError(404, err.message);
    throw err;
  }
  if (isUnreadable(note)) throw new HttpError(409, `${note.id} can't be read: ${note.problem}`);
  return { note, projectDir: app.projectDir };
}

export async function issuePreview(db: Database, ref: string): Promise<IssuePreview> {
  const { note, projectDir } = noteFor(db, ref);
  const where = githubRepo(projectDir);
  return {
    note: note.id,
    title: issueTitle(note),
    body: issueBody(note),
    ...("repo" in where ? { repo: where.repo } : { problem: where.problem }),
    gh: await ghState(),
    screenshot: note.screenshot !== undefined,
    ...(note.issue ? { issue: note.issue } : {}),
  };
}

const field = (v: unknown, name: string, max: number) => {
  if (typeof v !== "string" || v.trim() === "") throw new HttpError(400, `The issue needs a ${name}.`);
  if (v.length > max) throw new HttpError(400, `The ${name} can be at most ${max} characters.`);
  return v;
};

/** Handles `issues/...` below the app's notes API. Resolves false when `rest` isn't one of them. */
export async function handleIssues(req: http.IncomingMessage, res: http.ServerResponse, rest: string, db: Database): Promise<boolean> {
  const m = /^issues\/([\w-]{1,32})$/.exec(rest);
  if (!m) return false;
  const ref = m[1] as string;
  if (req.method === "GET") return sendJson(res, 200, await issuePreview(db, ref)), true;
  if (req.method !== "POST") throw new HttpError(405, "Use GET or POST.");
  const b = ((await readJson(req)) ?? {}) as { title?: unknown; body?: unknown };
  const title = field(b.title, "title", maxTitle).replace(/\s+/g, " ").trim();
  const body = field(b.body, "body", maxBody);
  const { note, projectDir } = noteFor(db, ref);
  if (note.issue) throw new HttpError(409, `${note.id} already has an issue: ${note.issue}`);
  const where = githubRepo(projectDir);
  if (!("repo" in where)) throw new HttpError(409, where.problem);
  if ((await ghState()) !== "ready") return sendJson(res, 200, { open: newIssueUrl(where.repo, title, body, note.id) }), true;
  try {
    const url = await createWithGh(where.repo, title, body, projectDir);
    setIssue(projectDir, note.id, url, parseId(note.id)?.abbreviation);
    return sendJson(res, 200, { url }), true;
  } catch (err) {
    if (err instanceof GhError) throw new HttpError(502, err.message);
    throw err;
  }
}
