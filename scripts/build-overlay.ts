// Bundles the browser code. Run by `npm run build`. Writes:
// - dist/modules/overlay/overlay.client.js: the overlay the gateway adds to every page, with
//   the inbox's notes list and Show me
// - dist/modules/inbox/inbox.page.js: the full inbox page on the PC (React)
// A running gateway serves the new bundle on the next page load (decision 0005), so the file
// is swapped in whole: written next to it first, then renamed over it.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(fileURLToPath(import.meta.url), "../..");
const outfile = path.join(root, "dist/modules/overlay/overlay.client.js");
const pageFile = path.join(root, "dist/modules/inbox/inbox.page.js");
const minify = process.env.RV_MINIFY !== "0";

const overlay = await build({
  entryPoints: [path.join(root, "src/modules/overlay/client/main.ts")],
  outfile,
  write: false,
  bundle: true,
  format: "iife",
  platform: "browser",
  // Safari 15 is the oldest iPhone browser the overlay supports.
  target: ["es2020", "safari15", "chrome100", "firefox100"],
  minify,
  legalComments: "eof",
  logLevel: "warning",
});

const page = await build({
  entryPoints: [path.join(root, "src/modules/inbox/client/page/main.tsx")],
  outfile: pageFile,
  write: false,
  bundle: true,
  format: "iife",
  platform: "browser",
  jsx: "automatic",
  target: ["es2020", "chrome100", "firefox100", "safari15"],
  define: { "process.env.NODE_ENV": JSON.stringify(minify ? "production" : "development") },
  minify,
  legalComments: "eof",
  logLevel: "warning",
});

for (const file of [...overlay.outputFiles, ...page.outputFiles]) {
  fs.mkdirSync(path.dirname(file.path), { recursive: true });
  const temp = `${file.path}.${process.pid}.tmp`;
  fs.writeFileSync(temp, file.contents);
  await replace(temp, file.path);
}

/** Renames over the old file. On Windows a reader holding it open can briefly block that. */
async function replace(from: string, to: string): Promise<void> {
  for (let tries = 0; ; tries++) {
    try {
      fs.renameSync(from, to);
      return;
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (tries >= 20 || (code !== "EPERM" && code !== "EBUSY" && code !== "EACCES")) {
        fs.rmSync(from, { force: true });
        throw err;
      }
      await new Promise((r) => setTimeout(r, 50));
    }
  }
}
