import assert from "node:assert/strict";
import { test } from "node:test";
import path from "node:path";
import { freePort, joinArgs, withLocalBins } from "./dev-server.ts";

test("puts each node_modules/.bin from the folder up in front of PATH, keeping its key", () => {
  const cwd = path.resolve("/work/app/web");
  const key = process.platform === "win32" ? "Path" : "PATH";
  const env = withLocalBins({ [key]: "existing", OTHER: "x" }, cwd);
  const parts = (env[key] as string).split(path.delimiter);
  assert.equal(parts[0], path.join(cwd, "node_modules", ".bin"));
  assert.equal(parts[1], path.join(path.dirname(cwd), "node_modules", ".bin"));
  assert.equal(parts.at(-1), "existing");
  assert.equal(env.OTHER, "x");
  assert.equal(Object.keys(env).filter((k) => k.toUpperCase() === "PATH").length, 1);
});

test("finds a free port", async () => {
  const port = await freePort();
  assert.ok(port > 0 && port < 65536);
});

test("quotes only arguments that need it", () => {
  assert.equal(joinArgs(["next", "dev", "-p", "4000"]), "next dev -p 4000");
  assert.equal(joinArgs(["node", "my server.js", ""]), 'node "my server.js" ""');
});
