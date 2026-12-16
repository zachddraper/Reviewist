import assert from "node:assert/strict";
import net from "node:net";
import { test } from "node:test";
import { freePort } from "../core/dev-server.ts";
import { listenFrom } from "./serve.ts";

const listen = (port: number) =>
  new Promise<net.Server>((resolve, reject) => {
    const s = net.createServer();
    s.once("error", reject);
    s.listen(port, () => resolve(s));
  });

test("a taken default port moves to the next free one", async () => {
  const port = await freePort();
  const taken = await listen(port);
  try {
    const server = await listenFrom(port, true, listen);
    assert.ok((server.address() as net.AddressInfo).port > port);
    server.close();
  } finally {
    taken.close();
  }
});

test("a taken port the developer chose is an error", async () => {
  const port = await freePort();
  const taken = await listen(port);
  try {
    await assert.rejects(
      listenFrom(port, false, listen),
      /Port \d+ is already in use/,
    );
  } finally {
    taken.close();
  }
});
