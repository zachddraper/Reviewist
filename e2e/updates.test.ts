// Full flow from the plan's step 7: the notes panel says a published release is out, with a link
// to what changed; `reviewist update --install` installs it (decision 0018), and Reviewist's own
// server restarts into it on the next page load while the app's dev server keeps running
// (decision 0013). GitHub and npm are stand-ins. Runs the built CLI: npm run test:e2e.
import assert from "node:assert/strict";
import { type ChildProcess, execFile } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { promisify } from "node:util";
import { type Browser, chromium, type Page } from "playwright";
import { freePort, root, type SampleApp, sampleApp, waitFor } from "./helpers.ts";

let app: SampleApp;
let dev: ChildProcess | undefined;
let output = "";
let browser: Browser;
let releases: http.Server;
let install: string;

/** A copy of the built Reviewist, as if installed from release 1.0.0. */
function installedCopy(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rv-e2e-install-"));
  for (const part of ["dist", "db"]) fs.cpSync(path.join(root, part), path.join(dir, part), { recursive: true });
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as Record<string, unknown>;
  fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ ...pkg, version: "1.0.0" }, null, 2));
  fs.symlinkSync(path.join(root, "node_modules"), path.join(dir, "node_modules"), "junction");
  return dir;
}

before(async () => {
  install = installedCopy();
  // GitHub's release list, with 1.1.0 carrying its package.
  const releasesPort = await freePort();
  releases = http
    .createServer((_req, res) => {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify([
          {
            tag_name: "v1.1.0",
            draft: false,
            prerelease: false,
            body: "- Something new\n<b>not markup</b>",
            html_url: "https://github.com/zachddraper/Reviewist/releases/tag/v1.1.0",
            assets: [{ name: "reviewist-1.1.0.tgz", browser_download_url: "https://example.invalid/reviewist-1.1.0.tgz" }],
          },
        ]),
      );
    })
    .listen(releasesPort, "127.0.0.1");
  // npm: "installing" 1.1.0 changes the version and a server-side file of the installed copy.
  const npm = path.join(install, "fake-npm.mjs");
  fs.writeFileSync(
    npm,
    `import fs from "node:fs";
const url = process.argv.at(-1);
const m = /reviewist-(\\d+\\.\\d+\\.\\d+)\\.tgz$/.exec(url);
const dir = ${JSON.stringify(install)};
const file = dir + "/package.json";
const pkg = JSON.parse(fs.readFileSync(file, "utf8"));
fs.writeFileSync(file, JSON.stringify({ ...pkg, version: m[1] }, null, 2));
fs.appendFileSync(dir + "/dist/modules/notes/index.js", "\\n// " + m[1] + "\\n");
`,
  );
  app = await sampleApp({
    cli: path.join(install, "dist", "app", "cli.js"),
    env: { REVIEWIST_INSTALL: "release", REVIEWIST_RELEASES_URL: `http://127.0.0.1:${releasesPort}/`, REVIEWIST_NPM: npm },
    stdio: "pipe",
  });
  app.reviewist("connect", "--abbreviation", "UP", "--yes");
  dev = await app.start();
  dev.stdout?.on("data", (c: Buffer) => (output += c.toString("utf8")));
  dev.stderr?.on("data", (c: Buffer) => (output += c.toString("utf8")));
  browser = await chromium.launch({ args: ["--proxy-server=direct://", "--proxy-bypass-list=*"] });
});

after(async () => {
  await browser?.close();
  dev?.kill("SIGTERM");
  // On Windows a kill doesn't reach what it started, which would keep these pipes, and the
  // test, open.
  dev?.stdout?.destroy();
  dev?.stderr?.destroy();
  releases?.close();
});

const overlay = (page: Page) => page.locator("reviewist-overlay");

test("the panel says the release is out; the command installs it and Reviewist restarts while the app keeps running", async () => {
  const page = await browser.newPage();
  const url = `http://127.0.0.1:${app.port}/`;
  // The daily check runs when Reviewist starts.
  await waitFor(async () => {
    const r = await fetch(`${url}__reviewist/api/inbox/updates`, { headers: { "x-reviewist": "1" } });
    assert.equal(((await r.json()) as { available?: { version: string } }).available?.version, "1.1.0");
  }, 20_000);
  await page.goto(url);
  const o = overlay(page);
  await o.locator("button.button").click();
  await o.locator(".notes-pill").click();
  await o.locator(".update-notice").getByText(/Reviewist 1\.1\.0 is out\. To install it, run reviewist update --install/).waitFor();
  assert.equal(await o.locator(".update-notice a").getAttribute("href"), "https://github.com/zachddraper/Reviewist/releases/tag/v1.1.0");
  // The app's address only reads what's on offer; installing is a command on the PC.
  const post = await fetch(`${url}__reviewist/api/inbox/updates/install`, { method: "POST", headers: { "x-reviewist": "1", "content-type": "application/json" }, body: '{"version":"1.1.0"}' });
  assert.ok(post.status === 404 || post.status === 405, `install from the app answered ${post.status}`);

  // Run without blocking this process, which serves the stand-in for GitHub's release list.
  const cli = async (...args: string[]) => (await promisify(execFile)(process.execPath, [path.join(install, "dist", "app", "cli.js"), ...args], { cwd: app.dir, env: app.env })).stdout;
  const shown = await cli("update");
  assert.match(shown, /Reviewist 1\.1\.0 is out[\s\S]*<b>not markup<\/b>/, "release notes are plain text");
  await cli("update", "--install");
  assert.equal(app.reviewist("--version").trim(), "1.1.0");
  // The next page load switches the running server to it.
  await waitFor(async () => {
    await page.goto(url);
    if (!output.includes("Reviewist's server restarted.")) throw new Error(`not restarted yet:\n${output}`);
  }, 30_000);
  // The app's own dev server started once, and still answers through Reviewist.
  assert.equal(output.match(/plain-app on/g)?.length, 1, output);
  const res = await fetch(url);
  assert.match(await res.text(), /<title>Plain/);
  await page.close();
});
