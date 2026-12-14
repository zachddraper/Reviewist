// Full flow from the plan's step 7: the inbox offers a published release with what changed,
// Update installs it, and Reviewist's own server restarts into it while the app's dev server
// keeps running (decision 0013). GitHub and npm are stand-ins. Runs the built CLI: npm run test:e2e.
import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { type Browser, chromium } from "playwright";
import { freePort, root, type SampleApp, sampleApp, waitFor } from "./helpers.ts";

let app: SampleApp;
let dev: ChildProcess | undefined;
let output = "";
let browser: Browser;
let releases: http.Server;
let install: string;
let inboxUrl: string;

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
  const inboxPort = await freePort();
  app.reviewist("settings", "set", "inbox.port", String(inboxPort));
  inboxUrl = `http://localhost:${inboxPort}/`;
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

test("the inbox offers the release; Update installs it and Reviewist restarts while the app keeps running", async () => {
  const page = await browser.newPage();
  await page.goto(inboxUrl);
  const notice = page.locator(".update");
  await notice.getByText("Reviewist 1.1.0 is out. You have 1.0.0.").waitFor();
  await notice.getByRole("button", { name: /What changed/ }).click();
  // Release notes are plain text.
  await notice.locator("pre").getByText("<b>not markup</b>").waitFor();

  await notice.getByRole("button", { name: "Update" }).click();
  await page.locator(".update").getByText("Updated Reviewist to 1.1.0.").waitFor({ timeout: 30_000 });
  assert.equal(app.reviewist("--version").trim(), "1.1.0");
  await waitFor(async () => {
    if (!output.includes("Reviewist's server restarted.")) throw new Error(`not restarted yet:\n${output}`);
  });
  // The app's own dev server started once, and still answers through Reviewist.
  assert.equal(output.match(/plain-app on/g)?.length, 1, output);
  const res = await fetch(`http://127.0.0.1:${app.port}/`);
  assert.match(await res.text(), /<title>Plain/);
  await page.locator(".update").getByRole("button", { name: "Close" }).click();
  await page.locator(".update").waitFor({ state: "detached" });
  await page.close();
});
