/** Reading files of the project being reviewed, and only those. */
import fs from "node:fs";
import path from "node:path";

/** The file's absolute path when it is inside `projectDir`, following links; else undefined. */
export function insideProject(projectDir: string, file: string): string | undefined {
  let real: string;
  let root: string;
  try {
    real = fs.realpathSync.native(path.resolve(projectDir, file));
    root = fs.realpathSync.native(projectDir);
  } catch {
    return undefined;
  }
  const rel = path.relative(root, real);
  if (rel === "" || rel.startsWith("..") || path.isAbsolute(rel)) return undefined;
  return real;
}

/** The path to show in a note: relative to the project, with forward slashes. */
export function shownPath(projectDir: string, file: string): string {
  let root = projectDir;
  try {
    root = fs.realpathSync.native(projectDir);
  } catch {
    // Use it as given.
  }
  return path.relative(root, file).split(path.sep).join("/");
}

export const inDependencies = (p: string) => /(^|[\\/])node_modules([\\/]|$)/.test(p);

/** Reads a project file of at most `maxBytes`, or returns undefined. */
export function readProjectFile(projectDir: string, file: string, maxBytes: number): string | undefined {
  const real = insideProject(projectDir, file);
  if (!real) return undefined;
  try {
    const stat = fs.statSync(real);
    if (!stat.isFile() || stat.size > maxBytes) return undefined;
    return fs.readFileSync(real, "utf8");
  } catch {
    return undefined;
  }
}

/** The version in the project's package.json, if it has one. */
export function appVersion(projectDir: string): string | undefined {
  const raw = readProjectFile(projectDir, "package.json", 1_000_000);
  if (!raw) return undefined;
  try {
    const v = (JSON.parse(raw) as { version?: unknown }).version;
    return typeof v === "string" && v.length <= 100 ? v : undefined;
  } catch {
    return undefined;
  }
}

const skipDirs = new Set(["node_modules", "dist", "build", "out", "coverage", "reviewist", "vendor"]);
const sourceFile = /\.(tsx|jsx|ts|js|mjs|cjs|vue|svelte|astro)$/;

/** Source files of the project, skipping dependencies, build output and hidden folders. */
export function sourceFiles(projectDir: string, max = 20_000): string[] {
  const out: string[] = [];
  const walk = (dir: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (out.length >= max) return;
      if (e.name.startsWith(".")) continue;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!skipDirs.has(e.name)) walk(full);
      } else if (e.isFile() && sourceFile.test(e.name) && !/\.d\.ts$/.test(e.name)) {
        out.push(full);
      }
    }
  };
  walk(projectDir);
  return out;
}
