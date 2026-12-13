// Bundles the overlay's browser code into one script that the gateway adds to every page.
// Run by `npm run build`; writes dist/modules/overlay/overlay.client.js.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(fileURLToPath(import.meta.url), "../..");

await build({
  entryPoints: [path.join(root, "src/modules/overlay/client/main.ts")],
  outfile: path.join(root, "dist/modules/overlay/overlay.client.js"),
  bundle: true,
  format: "iife",
  platform: "browser",
  // Safari 15 is the oldest iPhone browser the overlay supports.
  target: ["es2020", "safari15", "chrome100", "firefox100"],
  minify: process.env.RV_MINIFY !== "0",
  legalComments: "eof",
  logLevel: "warning",
});
