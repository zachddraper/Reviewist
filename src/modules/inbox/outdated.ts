/**
 * "May be outdated": the file a note's code location names has changed since the commit the
 * note was made on. Needs git and a known file. It's a label only and never changes a status.
 */
import { changedSince } from "../../core/git.ts";
import type { Note } from "../notes/index.ts";

/** The project file in a note's code location, as capture wrote it: "File: src/x.tsx, line 12". */
export function markedFile(codeLocation: string | undefined): string | undefined {
  const m = /^File: (.+?), line \d+/m.exec(codeLocation ?? "");
  return m?.[1];
}

// git is asked at most every few seconds per file, however often the inbox refreshes.
const cache = new Map<string, { at: number; value: boolean }>();
const fresh = 5_000;

export function mayBeOutdated(projectDir: string, note: Pick<Note, "commit" | "codeLocation">): boolean {
  const file = markedFile(note.codeLocation);
  if (!note.commit || !file) return false;
  const key = `${projectDir}\0${note.commit}\0${file}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < fresh) return hit.value;
  const value = changedSince(projectDir, note.commit, file) === true;
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 5000) cache.delete(cache.keys().next().value as string);
  return value;
}
