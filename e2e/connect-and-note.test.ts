// Full flow from the plan's step 2: connect a sample app with one command, run it behind
// the gateway, and write a note by command. Runs the built CLI: npm run test:e2e.
import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { after, test } from "node:test";
import { getPage, sampleApp, waitFor } from "./helpers.ts";

let devProcess: ChildProcess | undefined;

after(() => devProcess?.kill("SIGTERM"));

test("connect a sample app, run it behind Reviewist, and write a note by command", async () => {
  const sample = await sampleApp();
  const { dir: app, port, reviewist } = sample;
  const pkgFile = path.join(app, "package.json");

  // One command connects it.
  const connected = reviewist("connect", "--abbreviation", "PA", "--yes");
  assert.match(connected, /Connected plain-app as PA/);
  const devScript = (JSON.parse(fs.readFileSync(pkgFile, "utf8")) as { scripts: { dev: string } }).scripts.dev;
  assert.equal(devScript, `reviewist dev -- node server.mjs --port ${port}`);

  // The dev script's command, run as npm would, puts the gateway on the app's own port.
  // The gateway can answer before the dev server is up; until then it shows its own page.
  devProcess = await sample.start();
  const page = await getPage(port);
  assert.match(page, /<head><script src="\/__reviewist\/overlay.js"><\/script><title>Plain/);
  assert.match(page, new RegExp(`<p id="from">phone.example:${port}</p>`), "the app sees its own address");

  // A note written by command appears in the project's folder.
  const saved = JSON.parse(reviewist("note", "add", "--title", "Title wraps", "--tag", "Wording", "--json")) as { id: string };
  assert.equal(saved.id, "PA-000001");
  const file = path.join(app, "reviewist", "PA-000001", "NOTE.md");
  assert.match(fs.readFileSync(file, "utf8"), /^---\nname: PA-000001\ndescription: Title wraps\nstatus: New\ntags: \[Wording\]\n---/);
  assert.match(reviewist("note", "list"), /PA-000001 {2}New/);

  // Stopping Reviewist stops the dev server too. On Windows that happens through Ctrl+C in
  // the terminal, which a test can't send.
  if (process.platform === "win32") return;
  const exited = new Promise((r) => devProcess?.once("exit", r));
  devProcess.kill("SIGTERM");
  await exited;
  await waitFor(
    () =>
      new Promise<void>((resolve, reject) => {
        const s = net.connect(port, "127.0.0.1");
        s.once("connect", () => (s.destroy(), reject(new Error("still listening"))));
        s.once("error", () => resolve());
      }),
    5000,
  );
});
