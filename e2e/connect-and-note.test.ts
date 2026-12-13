// Full flow from the plan's step 2: connect a sample app with one command, run it behind
// the gateway, and write a note by command. Runs the built CLI: npm run test:e2e.
import assert from "node:assert/strict";
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(fileURLToPath(import.meta.url), "../..");
const cli = path.join(root, "dist", "app", "cli.js");
const home = fs.mkdtempSync(path.join(os.tmpdir(), "rv-e2e-home-"));
const env = { ...process.env, REVIEWIST_HOME: home };
let devProcess: ChildProcess | undefined;

after(() => devProcess?.kill("SIGTERM"));

function reviewist(cwd: string, ...args: string[]): string {
  return execFileSync(process.execPath, [cli, ...args], { cwd, env, encoding: "utf8" });
}

function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
  });
}

function getPage(port: number): Promise<string> {
  return new Promise((resolve, reject) => {
    http
      .get({ host: "127.0.0.1", port, path: "/", headers: { accept: "text/html", host: `phone.example:${port}` } }, (res) => {
        let body = "";
        res.on("data", (c) => (body += c));
        res.on("end", () => resolve(body));
      })
      .on("error", reject);
  });
}

async function waitFor<T>(fn: () => Promise<T>, ms = 15_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      if (Date.now() > end) throw err;
      await new Promise((r) => setTimeout(r, 200));
    }
  }
}

test("connect a sample app, run it behind Reviewist, and write a note by command", async () => {
  assert.ok(fs.existsSync(cli), "Build first: npm run build");
  const app = fs.mkdtempSync(path.join(os.tmpdir(), "rv-e2e-app-"));
  fs.cpSync(path.join(root, "e2e", "fixtures", "plain-app"), app, { recursive: true });
  const port = await freePort();
  const pkgFile = path.join(app, "package.json");
  fs.writeFileSync(pkgFile, fs.readFileSync(pkgFile, "utf8").replace("--port 4870", `--port ${port}`));
  execFileSync("git", ["init", "-q"], { cwd: app });

  // One command connects it.
  const connected = reviewist(app, "connect", "--abbreviation", "PA", "--yes");
  assert.match(connected, /Connected plain-app as PA/);
  const devScript = (JSON.parse(fs.readFileSync(pkgFile, "utf8")) as { scripts: { dev: string } }).scripts.dev;
  assert.equal(devScript, `reviewist dev -- node server.mjs --port ${port}`);

  // The dev script's command, run as npm would, puts the gateway on the app's own port.
  devProcess = spawn(process.execPath, [cli, "dev", "--", "node", "server.mjs", "--port", String(port)], {
    cwd: app,
    env,
    stdio: "ignore",
  });
  // The gateway can answer before the dev server is up; until then it shows its own page.
  const page = await waitFor(async () => {
    const body = await getPage(port);
    if (!body.includes("<title>Plain")) throw new Error("dev server not up yet");
    return body;
  });
  assert.match(page, /<head><script src="\/__reviewist\/overlay.js"><\/script><title>Plain/);
  assert.match(page, new RegExp(`<p id="from">phone.example:${port}</p>`), "the app sees its own address");

  // A note written by command appears in the project's folder.
  const saved = JSON.parse(reviewist(path.join(app), "note", "add", "--title", "Title wraps", "--tag", "Wording", "--json")) as { id: string };
  assert.equal(saved.id, "PA-000001");
  const file = path.join(app, "reviewist", "PA-000001", "NOTE.md");
  assert.match(fs.readFileSync(file, "utf8"), /^---\nname: PA-000001\ndescription: Title wraps\nstatus: New\ntags: \[Wording\]\n---/);
  assert.match(reviewist(app, "note", "list"), /PA-000001 {2}New/);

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
