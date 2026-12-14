// The README names every command `reviewist help` lists (decision 0019), so it can't fall behind
// the commands. Each line of the usage text names a command: its leading words, and a flag that
// is part of it (`update --install`).
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { usage } from "./commands.ts";

/** "agents add NAME ..." -> "agents add"; "update --install  Install..." -> "update --install". */
function commandsIn(text: string): string[] {
  const found = new Set<string>();
  for (const line of text.split("\n")) {
    if (!/^ {2}\S/.test(line)) continue;
    const words: string[] = [];
    for (const w of line.trim().split(/\s+/)) {
      if (/^[a-z][a-z-]*$/.test(w) || (words.length <= 1 && /^--[a-z-]+$/.test(w) && w !== "--")) words.push(w);
      else break;
    }
    if (words.length) found.add(words.join(" "));
  }
  return [...found];
}

test("the README names every command", () => {
  const readme = fs.readFileSync(new URL("../../README.md", import.meta.url), "utf8");
  const commands = commandsIn(usage);
  assert.ok(commands.length > 10, commands.join(", "));
  const missing = commands.filter((c) => !readme.includes(`reviewist ${c}`));
  assert.deepEqual(missing, [], `Add these to the README's Commands section: ${missing.map((c) => `reviewist ${c}`).join(", ")}`);
});
