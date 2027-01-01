// Builds the feedback package's entries (v1.1). Run by `npm run build`. Writes:
// - dist/feedback/index.js: `reviewist/feedback`, the browser part, as one ES module
// - dist/feedback/server.js: `reviewist/feedback/server`, for the developer's server (any runtime)
// - dist/feedback/connector.js: `reviewist/feedback/connector`, Claude's way into the reports, for
//   the developer's server (any runtime), with the official MCP library inside
// - dist/feedback/react.js: `reviewist/feedback/react`, the optional React template (v1.1 step 3).
//   It imports the browser part from ./index.js, so an app gets one copy of it, and React from
//   the app itself (a peer dependency).
// - dist/types/: their types, which package.json's "exports" point at
// Each entry is bundled whole, with nothing left to install: a developer's app only adds
// `reviewist` and imports these (decision 0025: updating is a version bump).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build, type BuildOptions } from "esbuild";

const root = path.resolve(fileURLToPath(import.meta.url), "../..");
const feedback = path.join(root, "src/modules/feedback");
const out = path.join(root, "dist/feedback");
const types = path.join(root, "dist/types");

const shared: BuildOptions = {
  bundle: true,
  format: "esm",
  // Safari 15 is the oldest iPhone browser Reviewist supports.
  target: ["es2020", "safari15", "chrome100", "firefox100", "node22"],
  legalComments: "eof",
  logLevel: "warning",
};

fs.rmSync(out, { recursive: true, force: true });
await build({ ...shared, entryPoints: [path.join(feedback, "client.ts")], outfile: path.join(out, "index.js"), platform: "browser" });
await build({ ...shared, entryPoints: [path.join(feedback, "server.ts")], outfile: path.join(out, "server.js"), platform: "neutral" });
await build({
  ...shared,
  entryPoints: [path.join(root, "src/modules/feedback-connector/server.ts")],
  outfile: path.join(out, "connector.js"),
  platform: "neutral",
  mainFields: ["module", "main"],
  // The MCP library's own parts for runtimes without Node, which work on Node too.
  conditions: ["workerd"],
});
// What's inside it that isn't Reviewist's keeps its license.
fs.writeFileSync(
  path.join(out, "connector.licenses.txt"),
  ["@modelcontextprotocol/server", "@modelcontextprotocol/core", "@opentelemetry/api", "zod"]
    .map((name) => `${name}\n\n${fs.readFileSync(path.join(root, "node_modules", name, "LICENSE"), "utf8").trim()}\n`)
    .join("\n---\n\n"),
);
await build({
  ...shared,
  entryPoints: [path.join(root, "src/modules/feedback-template/client.tsx")],
  outfile: path.join(out, "react.js"),
  platform: "browser",
  jsx: "automatic",
  external: ["react", "react-dom", "react/jsx-runtime"],
  // Next.js and other React frameworks run the template only in the browser.
  banner: { js: '"use client";' },
  plugins: [
    {
      name: "feedback-browser-part",
      setup(b) {
        b.onResolve({ filter: /\/feedback\/client\.ts$/ }, () => ({ path: "./index.js", external: true }));
      },
    },
  ],
});

// Types, with imports that end in .js as published packages expect.
fs.rmSync(types, { recursive: true, force: true });
execFileSync(process.execPath, [path.join(root, "node_modules/typescript/bin/tsc"), "-p", path.join(root, "tsconfig.package.json")], { stdio: "inherit" });
for (const file of fs.readdirSync(types, { recursive: true, withFileTypes: true })) {
  if (!file.isFile() || !file.name.endsWith(".d.ts")) continue;
  const full = path.join(file.parentPath, file.name);
  fs.writeFileSync(full, fs.readFileSync(full, "utf8").replace(/(from\s+["']\.{1,2}\/[^"']*?)\.ts(["'])/g, "$1.js$2"));
}
