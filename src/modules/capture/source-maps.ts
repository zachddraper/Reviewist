/**
 * Turning a place in the code the browser ran into a file and line in the project, using
 * the dev server's source maps. The browser only says where; the files are read here on the
 * PC, from the dev server or from the project folder, never from anywhere else.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { AnyMap, originalPositionFor, sourceContentFor, type TraceMap } from "@jridgewell/trace-mapping";
import { inDependencies, insideProject, readProjectFile } from "./project-files.ts";
import type { Frame } from "./stack.ts";

/** Fetches a path from the app's dev server, such as /_next/static/chunks/app.js. */
export type FetchDev = (pathAndQuery: string) => Promise<{ status: number; body: Buffer }>;

export type LocateContext = {
  /** The checkout serving the app. */
  projectDir: string;
  fetchDev: FetchDev;
};

export type SourcePlace = {
  /** Absolute path, when the file is in the project. */
  file?: string;
  /** The source's name in the map, when it isn't a project file. */
  source: string;
  line: number;
  /** The source as the dev server compiled it, from the map. */
  content?: string;
};

const maxFile = 64 * 1024 * 1024;

/** React marks frames of server components with these prefixes. */
const serverPrefixes = ["about://React/Server/", "rsc://React/Server/"];

type Generated = { kind: "file"; file: string } | { kind: "dev"; path: string };

/** Where the browser's file really is: a file in the project, or a path on the dev server. */
export function generatedLocation(url: string, projectDir: string): Generated | undefined {
  let u = url;
  for (const prefix of serverPrefixes) {
    if (u.startsWith(prefix)) u = u.slice(prefix.length).replace(/\?\d*$/, "");
  }
  if (u.startsWith("file://")) {
    let file: string;
    try {
      file = fileURLToPath(u);
    } catch {
      return undefined;
    }
    const real = insideProject(projectDir, file);
    return real ? { kind: "file", file: real } : undefined;
  }
  if (/^https?:\/\//.test(u)) {
    let parsed: URL;
    try {
      parsed = new URL(u);
    } catch {
      return undefined;
    }
    const p = parsed.pathname + parsed.search;
    if (p.startsWith("/__reviewist/")) return undefined;
    return { kind: "dev", path: p };
  }
  return undefined;
}

async function readGenerated(g: Generated, ctx: LocateContext): Promise<string | undefined> {
  if (g.kind === "file") return readProjectFile(ctx.projectDir, g.file, maxFile);
  const r = await ctx.fetchDev(g.path).catch(() => undefined);
  if (!r || r.status !== 200 || r.body.length > maxFile) return undefined;
  return r.body.toString("utf8");
}

async function readMap(g: Generated, code: string, ctx: LocateContext): Promise<unknown> {
  const ref = /\/\/[#@] sourceMappingURL=(\S+)\s*$/.exec(code.trimEnd())?.[1];
  if (!ref) return undefined;
  let text: string | undefined;
  if (ref.startsWith("data:")) {
    const m = /^data:application\/json[^,]*?(;base64)?,(.*)$/.exec(ref);
    if (!m) return undefined;
    text = m[1] ? Buffer.from(m[2] as string, "base64").toString("utf8") : decodeURIComponent(m[2] as string);
  } else if (g.kind === "file") {
    text = readProjectFile(ctx.projectDir, path.resolve(path.dirname(g.file), decodeURIComponent(ref)), maxFile);
  } else {
    const u = new URL(ref, `http://dev${g.path}`);
    if (u.host !== "dev") return undefined;
    text = await readGenerated({ kind: "dev", path: u.pathname + u.search }, ctx);
  }
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The project file a map's source name stands for, if there is one. */
export function projectFileFor(source: string, projectDir: string): string | undefined {
  if (source.startsWith("file://")) {
    try {
      return insideProject(projectDir, fileURLToPath(source));
    } catch {
      return undefined;
    }
  }
  let rest = source.replace(/^[a-z][\w+.-]*:\/\/[^/]*/i, "").replace(/\?.*$/, "");
  rest = rest.replace(/^\/?\[project\]\//, "").replace(/^(\.?\/)+/, "");
  if (path.isAbsolute(rest)) {
    const real = insideProject(projectDir, rest);
    if (real) return real;
  }
  // Try the whole path, then drop leading folders that only the bundler uses.
  const parts = rest.split("/").filter((p) => p && p !== "." && p !== "..");
  for (let i = 0; i < parts.length; i++) {
    const real = insideProject(projectDir, path.join(...parts.slice(i)));
    if (real && fs.statSync(real).isFile()) return real;
  }
  return undefined;
}

/** Follows a frame through its source map to the original file and line. */
export async function originalPlace(frame: Frame, ctx: LocateContext): Promise<SourcePlace | undefined> {
  const g = generatedLocation(frame.url, ctx.projectDir);
  if (!g) return undefined;
  const code = await readGenerated(g, ctx);
  if (code === undefined) return undefined;
  const raw = await readMap(g, code, ctx);
  if (!raw || typeof raw !== "object") return undefined;
  let map: TraceMap;
  try {
    map = new AnyMap(raw as ConstructorParameters<typeof AnyMap>[0]);
  } catch {
    return undefined;
  }
  const pos = originalPositionFor(map, { line: frame.line, column: Math.max(0, frame.column - 1) });
  if (pos.source === null || pos.line === null) return undefined;
  const file = projectFileFor(pos.source, ctx.projectDir);
  return {
    file: file && !inDependencies(file) ? file : undefined,
    source: pos.source,
    line: pos.line,
    content: sourceContentFor(map, pos.source) ?? undefined,
  };
}
