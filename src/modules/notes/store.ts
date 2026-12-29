/**
 * The `reviewist/` folder in a project: one folder per note, `archived/` for closed ones.
 * Every change goes through here, and a NOTE.md that can't be parsed is never overwritten.
 */
import fs from "node:fs";
import path from "node:path";
import { formatId, maxNumber, parseId, resolveRef } from "./ids.ts";
import { type Addition, type Note, type NoteFields, type NoteStatus, type NoteTag, type Reply, type ReplyScreenshot, shownStatus, type UnreadableNote } from "./model.ts";
import { NoteFileError, parseNote, renderNote, withIssue, withReply, withStatus, withTags } from "./note-file.ts";

export class NoteError extends Error {}

export const folderName = "reviewist";
export const archiveName = "archived";
const noteFile = "NOTE.md";
const counterFile = ".last-number";
const lockFile = ".lock";

/** Where a project's notes live. Pass the main checkout, not a worktree. */
export function notesFolder(projectDir: string): string {
  return path.join(projectDir, folderName);
}

/**
 * Creates the folder and its `.gitignore`. By default git ignores the whole folder; with
 * `trackInGit` it ignores only the lock file.
 */
export function ensureNotesFolder(projectDir: string, options: { trackInGit: boolean }): string {
  const dir = notesFolder(projectDir);
  fs.mkdirSync(path.join(dir, archiveName), { recursive: true });
  const ignore = options.trackInGit
    ? `# Reviewist notes are tracked in git (setting notes.trackInGit).\n${lockFile}\n`
    : "# Reviewist notes stay out of git (setting notes.trackInGit).\n*\n";
  const file = path.join(dir, ".gitignore");
  if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== ignore) fs.writeFileSync(file, ignore);
  return dir;
}

function writeAtomic(file: string, content: string): void {
  const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, content);
  fs.renameSync(tmp, file);
}

function sleep(ms: number) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/** Runs `fn` while holding the folder's lock, so two saves never get the same number. */
function withLock<T>(dir: string, fn: () => T): T {
  const file = path.join(dir, lockFile);
  const started = Date.now();
  for (;;) {
    try {
      fs.writeFileSync(file, String(process.pid), { flag: "wx" });
      break;
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
      const age = Date.now() - (fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
      if (age > 10_000) fs.rmSync(file, { force: true }); // Left by a process that died.
      else if (Date.now() - started > 15_000) throw new NoteError("The notes folder stayed locked. Try again.");
      else sleep(20);
    }
  }
  try {
    return fn();
  } finally {
    fs.rmSync(file, { force: true });
  }
}

function idsIn(dir: string, abbreviation?: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .filter((name) => {
      const id = parseId(name);
      return id && (!abbreviation || id.abbreviation === abbreviation);
    })
    .sort();
}

function lastNumber(dir: string, abbreviation: string): number {
  const remembered = Number.parseInt(fs.readFileSync(path.join(dir, counterFile), { encoding: "utf8", flag: "a+" }), 10);
  const seen = [...idsIn(dir, abbreviation), ...idsIn(path.join(dir, archiveName), abbreviation)].map(
    (id) => parseId(id)?.number ?? 0,
  );
  return Math.max(Number.isFinite(remembered) ? remembered : 0, 0, ...seen);
}

/**
 * Saves a new note as New and returns it. `files`, such as a screenshot, are written into the
 * note's folder before its NOTE.md.
 */
export function createNote(
  projectDir: string,
  abbreviation: string,
  fields: NoteFields,
  files: Readonly<Record<string, Uint8Array>> = {},
): Note {
  if (fields.title.trim() === "") throw new NoteError("A note needs a short description.");
  for (const name of Object.keys(files)) {
    if (!/^[\w-]+(\.[\w-]+)*$/.test(name) || name === noteFile) throw new NoteError(`"${name}" can't be a file in a note.`);
  }
  const dir = notesFolder(projectDir);
  if (!fs.existsSync(dir)) throw new NoteError(`${dir} doesn't exist. Connect the project first.`);
  return withLock(dir, () => {
    let n = lastNumber(dir, abbreviation) + 1;
    let folder: string;
    for (;;) {
      if (n > maxNumber) throw new NoteError(`${abbreviation} has used every note number up to ${maxNumber}.`);
      folder = path.join(dir, formatId(abbreviation, n));
      try {
        fs.mkdirSync(folder);
        break;
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
        n += 1;
      }
    }
    const id = formatId(abbreviation, n);
    for (const [name, data] of Object.entries(files)) fs.writeFileSync(path.join(folder, name), data);
    writeAtomic(path.join(folder, noteFile), renderNote(id, "New", fields));
    writeAtomic(path.join(dir, counterFile), `${n}\n`);
    return readNoteAt(folder, false) as Note;
  });
}

function readNoteAt(folder: string, archived: boolean): Note | UnreadableNote {
  const id = path.basename(folder);
  try {
    const raw = fs.readFileSync(path.join(folder, noteFile), "utf8");
    return { ...parseNote(raw, id), folder, archived };
  } catch (err) {
    const problem =
      err instanceof NoteFileError
        ? err.message
        : (err as NodeJS.ErrnoException).code === "ENOENT"
          ? "NOTE.md is missing."
          : `NOTE.md can't be read: ${(err as Error).message}`;
    return { id, folder, archived, problem };
  }
}

export function isUnreadable(n: Note | UnreadableNote): n is UnreadableNote {
  return "problem" in n;
}

/** Every note in the folder, open ones first, then archived ones when asked. */
export function listNotes(projectDir: string, options: { includeArchived?: boolean } = {}): (Note | UnreadableNote)[] {
  const dir = notesFolder(projectDir);
  const open = idsIn(dir).map((id) => readNoteAt(path.join(dir, id), false));
  if (!options.includeArchived) return open;
  const archive = path.join(dir, archiveName);
  return [...open, ...idsIn(archive).map((id) => readNoteAt(path.join(archive, id), true))];
}

/** Finds a note by `FB-000042`, `FB-42`, or `42` with the app's abbreviation. */
export function findNote(projectDir: string, ref: string, abbreviation?: string): Note | UnreadableNote {
  const id = resolveRef(ref, abbreviation);
  if (!id) throw new NoteError(`"${ref}" isn't a note ID${abbreviation ? ` for ${abbreviation}` : ""}.`);
  const dir = notesFolder(projectDir);
  for (const [folder, archived] of [
    [path.join(dir, id), false],
    [path.join(dir, archiveName, id), true],
  ] as const) {
    if (fs.existsSync(folder)) return readNoteAt(folder, archived);
  }
  throw new NoteError(`There's no note ${id}.`);
}

function readable(projectDir: string, ref: string, abbreviation?: string): Note {
  const note = findNote(projectDir, ref, abbreviation);
  if (isUnreadable(note)) throw new NoteError(`${note.id} can't be read, so it won't be changed: ${note.problem}`);
  return note;
}

function rewrite(note: Note, change: (raw: string) => string): void {
  const file = path.join(note.folder, noteFile);
  writeAtomic(file, change(fs.readFileSync(file, "utf8")));
}

/**
 * Moves an open note to New, In progress, Ready to check or Won't do. Closing and
 * reopening have their own functions, because they move the folder.
 */
export function setStatus(projectDir: string, ref: string, status: NoteStatus, abbreviation?: string): Note {
  if (status === "Closed") throw new NoteError("Use closeNote to close a note.");
  const note = readable(projectDir, ref, abbreviation);
  if (note.archived) throw new NoteError(`${note.id} is closed. Reopen it first.`);
  rewrite(note, (raw) => withStatus(raw, status));
  return readable(projectDir, note.id);
}

/** Links a note to the GitHub issue made from it (step 6). Archived notes keep theirs. */
export function setIssue(projectDir: string, ref: string, url: string, abbreviation?: string): Note {
  if (!/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+$/.test(url)) throw new NoteError("That isn't a GitHub issue address.");
  const note = readable(projectDir, ref, abbreviation);
  rewrite(note, (raw) => withIssue(raw, url));
  return readable(projectDir, note.id);
}

/** A picture to keep with a reply: its bytes and a short caption, such as Before. */
export type ReplyPicture = { bytes: Uint8Array; caption: string };

/** The most pictures one reply can carry, and the largest one (decision 0034). */
export const replyPictureLimits = { count: 4, bytes: 10 * 1024 * 1024 } as const;

/** png or jpg, from the file's first bytes; anything else isn't kept. */
function pictureKind(bytes: Uint8Array): "png" | "jpg" | undefined {
  if (bytes.length > 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return "png";
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return "jpg";
  return undefined;
}

export function addReply(
  projectDir: string,
  ref: string,
  reply: Omit<Reply, "at" | "screenshots"> & { at?: string },
  abbreviation?: string,
  pictures: readonly ReplyPicture[] = [],
): Note {
  if (reply.text.trim() === "") throw new NoteError("A reply needs some text.");
  if (reply.by.trim() === "") throw new NoteError("A reply needs to say who wrote it.");
  if (pictures.length > replyPictureLimits.count) throw new NoteError(`A reply can have at most ${replyPictureLimits.count} screenshots.`);
  const kinds = pictures.map((p, i) => {
    if (p.bytes.length > replyPictureLimits.bytes) throw new NoteError(`Screenshot ${i + 1} is larger than 10 MB.`);
    const kind = pictureKind(p.bytes);
    if (!kind) throw new NoteError(`Screenshot ${i + 1} isn't a PNG or JPEG picture.`);
    return kind;
  });
  const note = readable(projectDir, ref, abbreviation);
  const screenshots: ReplyScreenshot[] = [];
  let n = 1;
  try {
    pictures.forEach((p, i) => {
      while (fs.readdirSync(note.folder).some((f) => f.startsWith(`reply-${n}.`))) n += 1;
      const file = `reply-${n}.${kinds[i]}`;
      fs.writeFileSync(path.join(note.folder, file), p.bytes, { flag: "wx" });
      screenshots.push({ file, caption: p.caption });
    });
    rewrite(note, (raw) => withReply(raw, { ...reply, at: reply.at ?? new Date().toISOString(), ...(screenshots.length ? { screenshots } : {}) }));
  } catch (err) {
    for (const s of screenshots) fs.rmSync(path.join(note.folder, s.file), { force: true });
    throw err;
  }
  return readable(projectDir, note.id);
}

/**
 * Adds a new mark to an open note: a reply with where it was made, and its screenshot saved
 * beside the first as screenshot-2.jpg, screenshot-3.jpg and so on. Tags given are added.
 */
export function addToNote(
  projectDir: string,
  ref: string,
  input: { by: string; text: string; tags?: readonly NoteTag[]; addition: Omit<Addition, "screenshot">; screenshot?: Uint8Array },
  abbreviation?: string,
): Note {
  if (input.text.trim() === "") throw new NoteError("An addition needs some text.");
  if (input.by.trim() === "") throw new NoteError("A reply needs to say who wrote it.");
  const note = readable(projectDir, ref, abbreviation);
  if (note.archived) throw new NoteError(`${note.id} is closed. Reopen it first.`);
  const addition: Addition = { ...input.addition };
  if (input.screenshot) {
    let n = 2;
    while (fs.existsSync(path.join(note.folder, `screenshot-${n}.jpg`))) n += 1;
    addition.screenshot = `screenshot-${n}.jpg`;
    fs.writeFileSync(path.join(note.folder, addition.screenshot), input.screenshot, { flag: "wx" });
  }
  rewrite(note, (raw) => withReply(withTags(raw, input.tags ?? []), { by: input.by, at: new Date().toISOString(), text: input.text, addition }));
  return readable(projectDir, note.id);
}

/** Sets Closed and moves the whole folder to `archived/`. */
export function closeNote(projectDir: string, ref: string, abbreviation?: string): Note {
  const note = readable(projectDir, ref, abbreviation);
  if (note.archived) throw new NoteError(`${note.id} is already closed.`);
  const target = path.join(notesFolder(projectDir), archiveName, note.id);
  if (fs.existsSync(target)) throw new NoteError(`${target} already exists.`);
  rewrite(note, (raw) => withStatus(raw, "Closed"));
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.renameSync(note.folder, target);
  return readable(projectDir, note.id);
}

/**
 * Sends a note back to New with the reply that says why. A closed note moves back out of
 * `archived/`; a note that is Ready to check or Won't do stays where it is.
 */
export function reopenNote(projectDir: string, ref: string, reply: Omit<Reply, "at">, abbreviation?: string): Note {
  if (reply.text.trim() === "") throw new NoteError("Reopening needs a reply that says why.");
  if (reply.by.trim() === "") throw new NoteError("A reply needs to say who wrote it.");
  const note = readable(projectDir, ref, abbreviation);
  const reopen = (n: Note) => rewrite(n, (raw) => withReply(withStatus(raw, "New"), { ...reply, at: new Date().toISOString() }));
  if (!note.archived) {
    const shown = shownStatus(note);
    if (shown !== "Ready to check" && shown !== "Won't do") throw new NoteError(`${note.id} is ${shown}, so there's nothing to reopen.`);
    reopen(note);
    return readable(projectDir, note.id);
  }
  const target = path.join(notesFolder(projectDir), note.id);
  if (fs.existsSync(target)) throw new NoteError(`${target} already exists.`);
  fs.renameSync(note.folder, target);
  reopen({ ...note, folder: target, archived: false });
  return readable(projectDir, note.id);
}

/** How many notes "Clear archive" would delete. */
export function archiveCount(projectDir: string): number {
  return idsIn(path.join(notesFolder(projectDir), archiveName)).length;
}

/**
 * Deletes everything in `archived/` for good. `confirmedCount` is the count the person
 * agreed to; if the archive changed since, nothing is deleted. Numbers are never reused.
 */
export function clearArchive(projectDir: string, confirmedCount: number): number {
  const dir = notesFolder(projectDir);
  const archive = path.join(dir, archiveName);
  return withLock(dir, () => {
    const count = archiveCount(projectDir);
    if (count !== confirmedCount) throw new NoteError(`The archive now has ${count} notes, not ${confirmedCount}. Nothing was deleted.`);
    // Remember the highest number first, so it's never handed out again.
    const highest = Math.max(0, ...[...idsIn(dir), ...idsIn(archive)].map((id) => parseId(id)?.number ?? 0));
    const remembered = Number.parseInt(fs.readFileSync(path.join(dir, counterFile), { encoding: "utf8", flag: "a+" }), 10) || 0;
    writeAtomic(path.join(dir, counterFile), `${Math.max(highest, remembered)}\n`);
    for (const entry of fs.readdirSync(archive)) fs.rmSync(path.join(archive, entry), { recursive: true, force: true });
    return count;
  });
}

/** How many notes the project has, open and archived. */
export function noteCount(projectDir: string): number {
  const dir = notesFolder(projectDir);
  return idsIn(dir).length + idsIn(path.join(dir, archiveName)).length;
}

/**
 * Deletes the whole `reviewist/` folder for good, when an app is disconnected. `confirmedCount`
 * is the note count the person agreed to; if it changed since, nothing is deleted.
 */
export function deleteNotesFolder(projectDir: string, confirmedCount: number): void {
  const count = noteCount(projectDir);
  if (count !== confirmedCount) throw new NoteError(`The folder now has ${count} notes, not ${confirmedCount}. Nothing was deleted.`);
  fs.rmSync(notesFolder(projectDir), { recursive: true, force: true });
}

/** True once the project has any note, open or archived. The abbreviation is then fixed. */
export function hasNotes(projectDir: string): boolean {
  const dir = notesFolder(projectDir);
  const remembered = fs.existsSync(path.join(dir, counterFile))
    ? Number.parseInt(fs.readFileSync(path.join(dir, counterFile), "utf8"), 10) || 0
    : 0;
  return remembered > 0 || idsIn(dir).length > 0 || idsIn(path.join(dir, archiveName)).length > 0;
}
