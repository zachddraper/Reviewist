/**
 * Code location and snippet for a marked item: the component, file and line, and about 20
 * lines of source around it. Looked up on the PC; see decision 0003.
 */
import { findComponent } from "./find-component.ts";
import type { ComponentStep } from "./page-capture.ts";
import { readProjectFile, shownPath } from "./project-files.ts";
import { type LocateContext, originalPlace, projectFileFor } from "./source-maps.ts";
import { elementFrame } from "./stack.ts";

export type CodeLocation = {
  /** Lines for the note's Code location section. */
  text: string[];
  snippet?: string;
  language?: string;
};

/** Lines of source shown on each side of the located line. */
const around = 10;

export const languages: Record<string, string> = {
  tsx: "tsx",
  jsx: "jsx",
  ts: "ts",
  mts: "ts",
  cts: "ts",
  js: "js",
  mjs: "js",
  cjs: "js",
  vue: "vue",
  svelte: "svelte",
  astro: "astro",
  html: "html",
  css: "css",
};

type Found = { file?: string; shown: string; line: number; content?: string; exact: boolean };

export function snippetOf(content: string, line: number): { snippet: string; from: number; to: number } {
  const lines = content.replace(/\r\n?/g, "\n").replace(/\n$/, "").split("\n");
  const from = Math.max(1, line - around);
  const to = Math.min(lines.length, line + around);
  return { snippet: lines.slice(from - 1, to).join("\n"), from, to };
}

async function exactPlace(step: ComponentStep, ctx: LocateContext): Promise<Found | undefined> {
  if (step.stack) {
    const frame = elementFrame(step.stack, step.name);
    if (!frame) return undefined;
    const place = await originalPlace(frame, ctx).catch(() => undefined);
    if (!place?.file) return undefined;
    return { file: place.file, shown: shownPath(ctx.projectDir, place.file), line: place.line, content: place.content, exact: true };
  }
  if (step.source) {
    // Older React: "file:line:column", already in the original source.
    const m = /^(.*?):(\d+)(?::\d+)?$/.exec(step.source);
    const file = m ? projectFileFor(m[1] as string, ctx.projectDir) : undefined;
    if (!m || !file) return undefined;
    return { file, shown: shownPath(ctx.projectDir, file), line: Number(m[2]), exact: true };
  }
  return undefined;
}

/**
 * Finds where the marked item is written. Tries the item's own line, then the line where its
 * component starts, then the same for each component around it.
 */
export async function locate(steps: readonly ComponentStep[], ctx: LocateContext): Promise<CodeLocation | undefined> {
  if (steps.length === 0) return undefined;
  const chain = steps.map((s) => s.name);
  const inside = chain.slice(1, 4);
  const componentLine = (name: string) => `Component: ${name}${inside.length && name === chain[0] ? `, inside ${inside.join(" < ")}` : ""}`;
  let ambiguous: { name: string; files: string[] } | undefined;

  for (const [i, step] of steps.entries()) {
    const exact = i === 0 ? await exactPlace(step, ctx) : undefined;
    let found = exact;
    if (!found) {
      const defs = findComponent(ctx.projectDir, step.name);
      if (defs.length === 1) {
        const d = defs[0] as { file: string; line: number };
        found = { file: d.file, shown: shownPath(ctx.projectDir, d.file), line: d.line, exact: false };
      } else if (defs.length > 1 && !ambiguous) {
        ambiguous = { name: step.name, files: defs.slice(0, 5).map((d) => `${shownPath(ctx.projectDir, d.file)}:${d.line}`) };
      }
    }
    if (!found) continue;

    const content = (found.file ? readProjectFile(ctx.projectDir, found.file, 5_000_000) : undefined) ?? found.content;
    const text = [componentLine(step.name)];
    if (found.exact) text.push(`File: ${found.shown}, line ${found.line}`);
    else text.push(`File: ${found.shown}, line ${found.line}, where ${step.name} starts. The exact line couldn't be found.`);
    if (i > 0) text.push(`The marked item is inside ${chain.slice(0, i).join(" < ")}, which couldn't be found in the source.`);
    if (ambiguous && ambiguous.name !== step.name) text.push(`${ambiguous.name} is defined in more than one place: ${ambiguous.files.join(", ")}`);
    if (!content) return { text };
    const s = snippetOf(content, found.line);
    text.push(`Snippet: lines ${s.from} to ${s.to}`);
    return { text, snippet: s.snippet, language: languages[found.shown.split(".").at(-1)?.toLowerCase() ?? ""] };
  }

  const text = [componentLine(chain[0] as string), "File: not found in the project's source."];
  if (ambiguous) text.push(`${ambiguous.name} is defined in more than one place: ${ambiguous.files.join(", ")}`);
  return { text };
}
