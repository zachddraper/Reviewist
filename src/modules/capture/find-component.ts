/**
 * The fallback when the exact line can't be found, which is common in Safari: look the
 * component's name up in the project's own source and use the line where it starts.
 */
import fs from "node:fs";
import { sourceFiles } from "./project-files.ts";

export type Definition = { file: string; line: number };

const componentName = /^[A-Z_$][\w$]*$/;

/** Every place in the project's source where a component called `name` is defined. */
export function findComponent(projectDir: string, name: string): Definition[] {
  if (!componentName.test(name)) return [];
  const n = name.replace(/\$/g, "\\$");
  const pattern = new RegExp(
    `^\\s*(?:export\\s+)?(?:default\\s+)?(?:async\\s+)?(?:function\\s*\\*?\\s*${n}\\b|(?:const|let|var)\\s+${n}\\s*(?::[^=]+)?=|class\\s+${n}\\b)`,
  );
  const found: Definition[] = [];
  for (const file of sourceFiles(projectDir)) {
    let text: string;
    try {
      if (fs.statSync(file).size > 1_000_000) continue;
      text = fs.readFileSync(file, "utf8");
    } catch {
      continue;
    }
    if (!text.includes(name)) continue;
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (pattern.test(lines[i] as string)) found.push({ file, line: i + 1 });
    }
  }
  return found;
}
