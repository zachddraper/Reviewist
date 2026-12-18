/**
 * Reading and writing `NOTE.md`. Laid out like a skill: YAML front matter first (name,
 * description, status, tags, page, app version and commit), then the note, code location,
 * snippet, screenshot and replies as `##` sections.
 *
 * Text people write or a page supplies is kept as plain data: lines that would read as one
 * of our headings are escaped so they can't start a section.
 */
import { Document, isMap, isSeq, parseDocument } from "yaml";
import { type Addition, isStatus, isTag, type Mark, type Note, type NoteFields, type NoteStatus, type Reply, type ReplyScreenshot } from "./model.ts";

export type ParsedNote = Omit<Note, "folder" | "archived">;

export class NoteFileError extends Error {}

const sectionNames = {
  note: "Note",
  error: "Error",
  codeLocation: "Code location",
  snippet: "Snippet",
  screenshot: "Screenshot",
  replies: "Replies",
} as const;

/** The part of the Snippet section that holds the marked item's HTML. */
const htmlHeading = "### Marked HTML";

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

function fenced(code: string, language: string | undefined): string {
  const f = fence(code);
  const info = language && /^[\w+-]{1,20}$/.test(language) ? language : "";
  return `${f}${info}\n${code.replace(/\r\n?/g, "\n").replace(/\n+$/, "")}\n${f}\n`;
}

const finite = (n: number) => (Number.isFinite(n) ? Math.round(n) : 0);

function markFront(mark: Mark): Record<string, unknown> {
  const out: Record<string, unknown> = {
    kind: mark.kind,
    x: finite(mark.x),
    y: finite(mark.y),
    width: finite(mark.width),
    height: finite(mark.height),
    viewport: oneLine(mark.viewport),
  };
  if (mark.selector) out.selector = oneLine(mark.selector);
  return out;
}

function parseMark(value: unknown): Mark | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "object" || Array.isArray(value)) throw new NoteFileError(`"mark" must be a list of fields.`);
  const m = value as Record<string, unknown>;
  const num = (k: string) => {
    if (typeof m[k] !== "number") throw new NoteFileError(`"mark.${k}" must be a number.`);
    return m[k];
  };
  if (m.kind !== "item" && m.kind !== "box") throw new NoteFileError(`"mark.kind" must be item or box.`);
  return {
    kind: m.kind,
    x: num("x"),
    y: num("y"),
    width: num("width"),
    height: num("height"),
    viewport: String(m.viewport ?? ""),
    ...(typeof m.selector === "string" ? { selector: m.selector } : {}),
  };
}

/** The first fenced block in `text`: its language and its code. */
function firstFence(text: string): { language?: string; code: string } | undefined {
  const m = /^\s*(`{3,}|~{3,})([^\n]*)\n([\s\S]*?)\n\s*\1\s*$/.exec(text.trim());
  if (!m) return undefined;
  const language = (m[2] as string).trim();
  return { language: language || undefined, code: m[3] as string };
}

/** Splits the Snippet section into the source and the marked HTML, ignoring headings in code. */
function splitSnippet(text: string): { source: string; html?: string } {
  const lines = text.split("\n");
  let open: string | undefined;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string;
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (f) {
      const marker = f[1] as string;
      if (!open) open = marker;
      else if (marker[0] === open[0] && marker.length >= open.length && line.trim() === marker) open = undefined;
    }
    if (!open && line.trim() === htmlHeading) return { source: lines.slice(0, i).join("\n"), html: lines.slice(i + 1).join("\n") };
  }
  return { source: text };
}

/**
 * The newest `format` this Reviewist writes in a note's front matter. A note without one is
 * format 1. Format 2 (v1.1 step 4) adds who wrote a reply and whether it asks, in its heading.
 * A note from a newer Reviewist is read as unreadable, so it's never overwritten.
 */
export const noteFormat = 2;

/** Words in brackets after a reply's name, such as `(agent, asks)`. */
const replyTags = ["agent", "user", "developer", "public", "internal", "asks"] as const;
const tagGroup = new RegExp(`^(.*?)\\s+\\(((?:${replyTags.join("|")})(?:,\\s*(?:${replyTags.join("|")}))*)\\)$`);

function replyMeta(reply: Reply): string[] {
  const tags: string[] = [];
  if (reply.author && reply.author !== "developer") tags.push(reply.author);
  if (reply.visibility === "public") tags.push("public");
  if (reply.asks) tags.push("asks");
  return tags;
}

/** A name that would read as tags itself, such as "Bob (agent)", keeps its brackets apart. */
const safeName = (by: string) => oneLine(by).replace(/\(([^)]*)\)$/, "[$1]") || "Someone";

function replyHeading(reply: Reply): string {
  const tags = replyMeta(reply);
  return `### ${safeName(reply.by)}${tags.length ? ` (${tags.join(", ")})` : ""} · ${reply.at}`;
}

/** The name and the tags in a reply heading's name part. */
function readReplyName(text: string): Pick<Reply, "by" | "author" | "visibility" | "asks"> {
  const m = tagGroup.exec(text.trim());
  if (!m) return { by: text };
  const tags = (m[2] as string).split(",").map((t) => t.trim());
  const author = tags.find((t) => t === "agent" || t === "user" || t === "developer") as Reply["author"];
  return {
    by: m[1] as string,
    ...(author && author !== "developer" ? { author } : {}),
    ...(tags.includes("public") ? { visibility: "public" as const } : {}),
    ...(tags.includes("asks") ? { asks: true } : {}),
  };
}

const oneLine = (s: string) => s.replace(/\s+/g, " ").trim();

/** Starts the part of a reply that holds a mark added with it. */
const additionHeading = "#### Added mark";

function renderAddition(a: Addition): string {
  const front: Record<string, unknown> = {};
  if (a.page) front.page = oneLine(a.page);
  if (a.device) front.device = oneLine(a.device);
  if (a.mark) front.mark = markFront(a.mark);
  if (a.codeLocation) front.code_location = a.codeLocation.replace(/\r\n?/g, "\n").trim();
  const parts = [`${additionHeading}\n`];
  if (Object.keys(front).length) parts.push(fenced(new Document(front).toString().trimEnd(), "yaml"));
  if (a.screenshot) parts.push(`![Screenshot](${encodeURI(a.screenshot)})\n`);
  return parts.join("\n");
}

/** Starts the part of a reply that holds its pictures (decision 0034). */
const screenshotsHeading = "#### Screenshots";

/** A caption kept to one short line that can't end the image's alt text. */
export function screenshotCaption(caption: string): string {
  return oneLine(caption).replace(/[[\]()\\]/g, "").slice(0, 40).trim() || "Screenshot";
}

function renderScreenshots(shots: readonly ReplyScreenshot[]): string {
  return `${screenshotsHeading}\n\n${shots.map((s) => `![${screenshotCaption(s.caption)}](${encodeURI(s.file)})`).join("\n")}\n`;
}

export function renderReply(reply: Reply): string {
  let body = `${replyHeading(reply)}\n\n${escapeText(reply.text)}\n`;
  if (reply.screenshots?.length) body += `\n${renderScreenshots(reply.screenshots)}`;
  return reply.addition ? `${body}\n${renderAddition(reply.addition)}` : body;
}

/** Takes the reply's pictures out of its lines (they come before any added mark). */
function takeScreenshots(lines: string[]): { lines: string[]; screenshots?: ReplyScreenshot[] } {
  const at = lines.findIndex((l) => l.trim() === screenshotsHeading);
  if (at < 0) return { lines };
  let end = lines.findIndex((l, i) => i > at && l.trim() === additionHeading);
  if (end < 0) end = lines.length;
  const screenshots: ReplyScreenshot[] = [];
  for (const l of lines.slice(at + 1, end)) {
    const m = /^!\[([^\]]*)\]\(([^)]+)\)\s*$/.exec(l.trim());
    if (m) screenshots.push({ caption: m[1] as string, file: decodeURI(m[2] as string) });
  }
  return { lines: [...lines.slice(0, at), ...lines.slice(end)], ...(screenshots.length ? { screenshots } : {}) };
}

/** Splits a reply's lines into its text and the added mark, ignoring headings in code. */
function parseReplyBody(lines: string[]): { text: string; addition?: Addition } {
  let open: string | undefined;
  let at = -1;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as string;
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (f) {
      const marker = f[1] as string;
      if (!open) open = marker;
      else if (marker[0] === open[0] && marker.length >= open.length && line.trim() === marker) open = undefined;
    }
    if (!open && line.trim() === additionHeading) {
      at = i;
      break;
    }
  }
  if (at < 0) return { text: unescapeText(lines.join("\n")) };
  const rest = lines.slice(at + 1).join("\n");
  const addition: Addition = {};
  const block = /^\s*(`{3,}|~{3,})yaml[^\n]*\n([\s\S]*?)\n\s*\1\s*$/m.exec(rest);
  if (block) {
    const doc = parseDocument(block[2] as string);
    if (doc.errors.length > 0) throw new NoteFileError(`An added mark isn't valid YAML: ${doc.errors[0]?.message}`);
    const f = (doc.toJS() ?? {}) as Record<string, unknown>;
    if (typeof f !== "object" || Array.isArray(f)) throw new NoteFileError("An added mark must be a list of fields.");
    addition.page = optionalString(f, "page");
    addition.device = optionalString(f, "device");
    addition.mark = parseMark(f.mark);
    addition.codeLocation = optionalString(f, "code_location");
  }
  const shot = /!\[[^\]]*\]\(([^)]+)\)/.exec(block ? rest.slice((block.index ?? 0) + block[0].length) : rest)?.[1];
  if (shot) addition.screenshot = decodeURI(shot);
  for (const k of Object.keys(addition) as (keyof Addition)[]) if (addition[k] === undefined) delete addition[k];
  return { text: unescapeText(lines.slice(0, at).join("\n")), addition };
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
  if (fields.device) front.device = oneLine(fields.device);
  if (fields.mark) front.mark = markFront(fields.mark);
  if (fields.issue) front.issue = oneLine(fields.issue);

  const doc = new Document(front);
  const tagNode = doc.get("tags", true);
  if (isSeq(tagNode)) tagNode.flow = true;
  const parts = [`---\n${doc.toString({ flowCollectionPadding: false }).trimEnd()}\n---\n`];
  parts.push(`## ${sectionNames.note}\n\n${escapeText(fields.text) || "(no text)"}\n`);
  if (fields.error) parts.push(`## ${sectionNames.error}\n\n${fenced(fields.error, "text")}`);
  if (fields.codeLocation) parts.push(`## ${sectionNames.codeLocation}\n\n${escapeText(fields.codeLocation)}\n`);
  if (fields.snippet || fields.html) {
    const blocks: string[] = [];
    if (fields.snippet) blocks.push(fenced(fields.snippet, fields.snippetLanguage));
    if (fields.html) blocks.push(`${htmlHeading}\n\n${fenced(fields.html, "html")}`);
    parts.push(`## ${sectionNames.snippet}\n\n${blocks.join("\n")}`);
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
    if (!cur) return;
    const { lines, screenshots } = takeScreenshots(buf);
    const { text, addition } = parseReplyBody(lines);
    replies.push({ ...cur, text, ...(screenshots ? { screenshots } : {}), ...(addition ? { addition } : {}) });
  };
  for (const line of text.split("\n")) {
    const h = /^### (.*) · (\S+)\s*$/.exec(line);
    if (h) {
      push();
      cur = { ...readReplyName(h[1] as string), at: h[2] as string, text: "" };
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

  if (f.format !== undefined && (typeof f.format !== "number" || !Number.isInteger(f.format) || f.format < 1))
    throw new NoteFileError(`"format" must be a whole number.`);
  if (typeof f.format === "number" && f.format > noteFormat)
    throw new NoteFileError(`It was written by a newer Reviewist (format ${f.format}). Update Reviewist to read it.`);
  if (f.name !== expectedId) throw new NoteFileError(`"name" is ${JSON.stringify(f.name)}, but the folder is ${expectedId}.`);
  if (typeof f.description !== "string" || f.description.trim() === "") throw new NoteFileError(`"description" is missing.`);
  if (!isStatus(f.status)) throw new NoteFileError(`"status" ${JSON.stringify(f.status)} isn't one Reviewist knows.`);
  const tagList = f.tags ?? [];
  if (!Array.isArray(tagList) || !tagList.every(isTag)) throw new NoteFileError(`"tags" must be a list of Bug, Idea, Confusing or Wording.`);

  const s = sections(body);
  const snippetParts = splitSnippet(s.get(sectionNames.snippet) ?? "");
  const snippetText = snippetParts.source.trim();
  const source = snippetText ? firstFence(snippetText) : undefined;
  const html = snippetParts.html?.trim() ? firstFence(snippetParts.html) : undefined;
  const shot = s.get(sectionNames.screenshot);
  const screenshot = shot ? /!\[[^\]]*\]\(([^)]+)\)/.exec(shot)?.[1] : undefined;
  const codeLocation = s.get(sectionNames.codeLocation);
  const errorText = s.get(sectionNames.error)?.trim();
  const issue = optionalString(f, "issue");

  return {
    id: expectedId,
    title: f.description.trim(),
    status: f.status,
    tags: tagList,
    page: optionalString(f, "page"),
    appVersion: optionalString(f, "app_version"),
    commit: optionalString(f, "commit"),
    device: optionalString(f, "device"),
    mark: parseMark(f.mark),
    text: unescapeText(s.get(sectionNames.note) ?? ""),
    codeLocation: codeLocation ? unescapeText(codeLocation) : undefined,
    snippet: source?.code ?? (snippetText || undefined),
    snippetLanguage: source?.language,
    html: html?.code ?? (snippetParts.html?.trim() || undefined),
    screenshot: screenshot ? decodeURI(screenshot) : undefined,
    error: errorText ? (firstFence(errorText)?.code ?? errorText) : undefined,
    issue: issue && /^https:\/\/\S+$/.test(issue) ? issue : undefined,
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

/** Records the note's GitHub issue in the front matter and leaves everything else as written. */
export function withIssue(raw: string, url: string): string {
  const { frontText, body } = splitFrontMatter(raw);
  const doc = parseDocument(frontText);
  if (doc.errors.length > 0 || !isMap(doc.contents)) throw new NoteFileError("The front matter can't be read.");
  doc.set("issue", oneLine(url));
  return `---\n${doc.toString({ flowCollectionPadding: false }).trimEnd()}\n---\n${body}`;
}

/** Adds tags to the front matter, keeping the ones it has, and leaves everything else as written. */
export function withTags(raw: string, add: readonly string[]): string {
  const { frontText, body } = splitFrontMatter(raw);
  const doc = parseDocument(frontText);
  if (doc.errors.length > 0 || !isMap(doc.contents)) throw new NoteFileError("The front matter can't be read.");
  const have = (doc.toJS() as { tags?: unknown }).tags;
  const list = Array.isArray(have) ? have.map(String) : [];
  const next = [...list, ...add.filter((t) => !list.includes(t))];
  if (next.length === list.length) return raw;
  const node = doc.createNode(next);
  node.flow = true;
  doc.set("tags", node);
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
  // A reply with tags needs format 2 to be read as meant; older notes are upgraded as they're written.
  let front = frontText;
  if (replyMeta(reply).length) {
    const doc = parseDocument(frontText);
    if (doc.errors.length > 0 || !isMap(doc.contents)) throw new NoteFileError("The front matter can't be read.");
    const have = doc.get("format");
    if (typeof have !== "number" || have < noteFormat) {
      doc.set("format", noteFormat);
      front = doc.toString({ flowCollectionPadding: false }).trimEnd();
    }
  }
  return `---\n${front}\n---\n${next}`;
}
