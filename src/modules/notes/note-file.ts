/**
 * Reading and writing `NOTE.md`. Laid out like a skill: YAML front matter first (name,
 * description, status, tags, page, app version and commit), then the note, code location,
 * snippet, screenshot and replies as `##` sections.
 *
 * Text people write or a page supplies is kept as plain data: lines that would read as one
 * of our headings are escaped so they can't start a section.
 */
import { Document, isMap, isSeq, parseDocument } from "yaml";
import { isStatus, isTag, type Note, type NoteFields, type NoteStatus, type Reply } from "./model.ts";

export type ParsedNote = Omit<Note, "folder" | "archived">;

export class NoteFileError extends Error {}

const sectionNames = {
  note: "Note",
  codeLocation: "Code location",
  snippet: "Snippet",
  screenshot: "Screenshot",
  replies: "Replies",
} as const;

const headingLike = /^(\s{0,3})(#{1,6}(\s|$))/;
const escapedHeading = /^(\s{0,3})\\(#{1,6}(\s|$))/;

/** Keeps free text from starting a section of its own. */
export function escapeText(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(headingLike, "$1\\$2"))
    .join("\n")
    .trim();
}

function unescapeText(text: string): string {
  return text
    .split("\n")
    .map((line) => line.replace(escapedHeading, "$1$2"))
    .join("\n")
    .trim();
}

function fence(code: string): string {
  const longest = Math.max(2, ...Array.from(code.matchAll(/`+/g), (m) => m[0].length));
  return "`".repeat(longest + 1);
}

function replyHeading(reply: Reply): string {
  return `### ${oneLine(reply.by)} · ${reply.at}`;
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

export function renderReply(reply: Reply): string {
  return `${replyHeading(reply)}\n\n${escapeText(reply.text)}\n`;
}

/** The whole file for a new note. */
export function renderNote(id: string, status: NoteStatus, fields: NoteFields): string {
  const front: Record<string, unknown> = {
    name: id,
    description: oneLine(fields.title),
    status,
    tags: fields.tags,
  };
  if (fields.page) front.page = oneLine(fields.page);
  if (fields.appVersion) front.app_version = oneLine(fields.appVersion);
  if (fields.commit) front.commit = oneLine(fields.commit);

  const doc = new Document(front);
  const tagNode = doc.get("tags", true);
  if (isSeq(tagNode)) tagNode.flow = true;
  const parts = [`---\n${doc.toString({ flowCollectionPadding: false }).trimEnd()}\n---\n`];
  parts.push(`## ${sectionNames.note}\n\n${escapeText(fields.text) || "(no text)"}\n`);
  if (fields.codeLocation) parts.push(`## ${sectionNames.codeLocation}\n\n${escapeText(fields.codeLocation)}\n`);
  if (fields.snippet) {
    const f = fence(fields.snippet);
    parts.push(`## ${sectionNames.snippet}\n\n${f}\n${fields.snippet.replace(/\r\n?/g, "\n").replace(/\n+$/, "")}\n${f}\n`);
  }
  if (fields.screenshot) parts.push(`## ${sectionNames.screenshot}\n\n![Screenshot](${encodeURI(fields.screenshot)})\n`);
  parts.push(`## ${sectionNames.replies}\n`);
  return parts.join("\n");
}

type Split = { frontText: string; body: string };

function splitFrontMatter(raw: string): Split {
  const text = raw.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!m) throw new NoteFileError("NOTE.md doesn't start with front matter between --- lines.");
  return { frontText: m[1] as string, body: text.slice(m[0].length) };
}

/** Splits the body into `##` sections, ignoring headings inside code fences. */
function sections(body: string): Map<string, string> {
  const out = new Map<string, string>();
  let current: string | undefined;
  let buf: string[] = [];
  let open: string | undefined;
  const flush = () => {
    if (current !== undefined) out.set(current, buf.join("\n"));
  };
  for (const line of body.split("\n")) {
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (f) {
      const marker = f[1] as string;
      if (!open) open = marker;
      else if (marker[0] === open[0] && marker.length >= open.length && line.trim() === marker) open = undefined;
    }
    const h = open ? undefined : /^## (.+?)\s*$/.exec(line);
    if (h) {
      flush();
      current = h[1] as string;
      buf = [];
    } else if (current !== undefined) {
      buf.push(line);
    }
  }
  flush();
  return out;
}

function parseReplies(text: string): Reply[] {
  const replies: Reply[] = [];
  let cur: Reply | undefined;
  let buf: string[] = [];
  const push = () => {
    if (cur) replies.push({ ...cur, text: unescapeText(buf.join("\n")) });
  };
  for (const line of text.split("\n")) {
    const h = /^### (.*) · (\S+)\s*$/.exec(line);
    if (h) {
      push();
      cur = { by: h[1] as string, at: h[2] as string, text: "" };
      buf = [];
    } else if (cur) {
      buf.push(line);
    } else if (line.trim() !== "") {
      throw new NoteFileError("The Replies section has text before its first reply heading.");
    }
  }
  push();
  return replies;
}

function optionalString(front: Record<string, unknown>, key: string): string | undefined {
  const v = front[key];
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string" && typeof v !== "number") throw new NoteFileError(`"${key}" must be text.`);
  return String(v);
}

/** Reads a NOTE.md. Throws NoteFileError when it can't be trusted. */
export function parseNote(raw: string, expectedId: string): ParsedNote {
  const { frontText, body } = splitFrontMatter(raw);
  const doc = parseDocument(frontText);
  if (doc.errors.length > 0) throw new NoteFileError(`The front matter isn't valid YAML: ${doc.errors[0]?.message}`);
  const front = doc.toJS() as unknown;
  if (!front || typeof front !== "object" || Array.isArray(front)) throw new NoteFileError("The front matter must be a list of fields.");
  const f = front as Record<string, unknown>;

  if (f.name !== expectedId) throw new NoteFileError(`"name" is ${JSON.stringify(f.name)}, but the folder is ${expectedId}.`);
  if (typeof f.description !== "string" || f.description.trim() === "") throw new NoteFileError(`"description" is missing.`);
  if (!isStatus(f.status)) throw new NoteFileError(`"status" ${JSON.stringify(f.status)} isn't one Reviewist knows.`);
  const tagList = f.tags ?? [];
  if (!Array.isArray(tagList) || !tagList.every(isTag)) throw new NoteFileError(`"tags" must be a list of Bug, Idea, Confusing or Wording.`);

  const s = sections(body);
  const snippetText = s.get(sectionNames.snippet);
  const snippet = snippetText ? /^\s*(`{3,}|~{3,})[^\n]*\n([\s\S]*?)\n\s*\1\s*$/.exec(snippetText.trim())?.[2] : undefined;
  const shot = s.get(sectionNames.screenshot);
  const screenshot = shot ? /!\[[^\]]*\]\(([^)]+)\)/.exec(shot)?.[1] : undefined;
  const codeLocation = s.get(sectionNames.codeLocation);

  return {
    id: expectedId,
    title: f.description.trim(),
    status: f.status,
    tags: tagList,
    page: optionalString(f, "page"),
    appVersion: optionalString(f, "app_version"),
    commit: optionalString(f, "commit"),
    text: unescapeText(s.get(sectionNames.note) ?? ""),
    codeLocation: codeLocation ? unescapeText(codeLocation) : undefined,
    snippet: snippet ?? (snippetText?.trim() || undefined),
    screenshot: screenshot ? decodeURI(screenshot) : undefined,
    replies: parseReplies(s.get(sectionNames.replies) ?? ""),
  };
}

/** Changes the status in the front matter and leaves everything else as written. */
export function withStatus(raw: string, status: NoteStatus): string {
  const { frontText, body } = splitFrontMatter(raw);
  const doc = parseDocument(frontText);
  if (doc.errors.length > 0 || !isMap(doc.contents)) throw new NoteFileError("The front matter can't be read.");
  doc.set("status", status);
  return `---\n${doc.toString({ flowCollectionPadding: false }).trimEnd()}\n---\n${body}`;
}

/** Adds a reply at the end of the Replies section, adding the section if it's missing. */
export function withReply(raw: string, reply: Reply): string {
  const { frontText, body } = splitFrontMatter(raw);
  const hasReplies = sections(body).has(sectionNames.replies);
  let next = body.replace(/\s*$/, "\n");
  if (!hasReplies) next += `\n## ${sectionNames.replies}\n`;
  else if (sectionNames.replies !== [...sections(body).keys()].at(-1)) {
    throw new NoteFileError("Replies isn't the last section, so a reply can't be added safely.");
  }
  next += `\n${renderReply(reply)}`;
  return `---\n${frontText}\n---\n${next}`;
}
