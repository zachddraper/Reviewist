/**
 * Where an error happened, for a note saved from one (step 6): the file and line, about 20
 * lines of source around it, and its stack with each frame mapped to the project's source
 * where the app's source maps allow. Looked up on the PC, like the code location of a mark.
 */
import { type CodeLocation, languages, snippetOf } from "./locate.ts";
import type { PageError } from "./page-capture.ts";
import { inDependencies, readProjectFile, shownPath } from "./project-files.ts";
import { type LocateContext, originalPlace, projectFileFor } from "./source-maps.ts";
import { type Frame, parseStack } from "./stack.ts";

/** Stack frames looked up in the source maps, at most. */
const maxFrames = 12;

type Place = { file: string; line: number; content?: string };

/** "src/app/page.tsx (8:21)", "src/app/page.tsx:8:21" or "src/app/page.tsx:8". */
function fromLocation(location: string, projectDir: string): Place | undefined {
  const m = /^\s*(.+?)(?:\s*\((\d+):\d+\)|:(\d+)(?::\d+)?)(?:\s*@.*)?\s*$/.exec(location);
  if (!m) return undefined;
  const file = projectFileFor(m[1] as string, projectDir);
  if (!file || inDependencies(file)) return undefined;
  return { file, line: Number(m[2] ?? m[3]) };
}

async function mapFrame(frame: Frame, ctx: LocateContext): Promise<Place | undefined> {
  // A frame can already name a project file, such as a server error's file:// address.
  const direct = projectFileFor(frame.url, ctx.projectDir);
  if (direct && !inDependencies(direct) && !/[\\/]\.next[\\/]/.test(direct)) return { file: direct, line: frame.line };
  const place = await originalPlace(frame, ctx).catch(() => undefined);
  return place?.file ? { file: place.file, line: place.line, content: place.content } : undefined;
}

export type ErrorDetails = {
  /** For the note's Error section: the kind and message, then the stack. */
  text: string;
  location?: CodeLocation;
};

/** The error's text and code location. Never throws: what can't be found is left out. */
export async function errorDetails(error: PageError, ctx: LocateContext): Promise<ErrorDetails> {
  const frames = error.stack ? parseStack(error.stack).slice(0, maxFrames) : [];
  const mapped = await Promise.all(frames.map((f) => mapFrame(f, ctx)));
  let place = error.location ? fromLocation(error.location, ctx.projectDir) : undefined;
  place ??= mapped.find((p) => p !== undefined);

  // Frames in the project's own files, with the ones in the framework and libraries between them
  // counted rather than listed.
  const stackLines: string[] = [];
  let skipped = 0;
  const flush = () => {
    if (skipped) stackLines.push(`    … ${skipped} frame${skipped === 1 ? "" : "s"} in the framework or libraries`);
    skipped = 0;
  };
  frames.forEach((f, i) => {
    const p = mapped[i];
    if (!p) return void skipped++;
    flush();
    stackLines.push(`    at ${f.name || "<anonymous>"} (${shownPath(ctx.projectDir, p.file)}:${p.line})`);
  });
  flush();
  const head = `${error.kind ? `${error.kind}: ` : ""}${error.message}`.trim();
  const text = [head, ...stackLines].join("\n");
  if (!place) return { text };

  const shown = shownPath(ctx.projectDir, place.file);
  const lines = [`File: ${shown}, line ${place.line}, where the error was thrown`];
  const content = readProjectFile(ctx.projectDir, place.file, 5_000_000) ?? place.content;
  if (!content) return { text, location: { text: lines } };
  const s = snippetOf(content, place.line);
  lines.push(`Snippet: lines ${s.from} to ${s.to}`);
  return { text, location: { text: lines, snippet: s.snippet, language: languages[shown.split(".").at(-1)?.toLowerCase() ?? ""] } };
}
