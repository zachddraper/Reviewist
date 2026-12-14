import assert from "node:assert/strict";
import { test } from "node:test";
import { freePort, joinArgs } from "./dev-server.ts";

test("finds a free port", async () => {
  const port = await freePort();
  assert.ok(port > 0 && port < 65536);
});

test("quotes only arguments that need it", () => {
  assert.equal(joinArgs(["next", "dev", "-p", "4000"]), "next dev -p 4000");
  assert.equal(joinArgs(["node", "my server.js", ""]), 'node "my server.js" ""');
});
