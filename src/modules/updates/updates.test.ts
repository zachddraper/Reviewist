import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import type net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { openDatabase } from "../../core/db/index.ts";
import { checkNow, newestRelease, offered, skip } from "./releases.ts";
import { installRelease } from "./install.ts";
import { requestSupport, supportBody, supportIssueUrl } from "./support.ts";
import { isNewer, parseVersion } from "./version.ts";

process.env.REVIEWIST_HOME = fs.mkdtempSync(path.join(os.tmpdir(), "rv-updates-home-"));

const servers: http.Server[] = [];
after(() => servers.forEach((s) => s.close()));

/** A local stand-in for a GitHub API answer. */
async function serveJson(body: unknown): Promise<string> {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  });
  servers.push(server);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  return `http://127.0.0.1:${(server.address() as net.AddressInfo).port}/`;
}

const release = (version: string, extra: Record<string, unknown> = {}) => ({
  tag_name: `v${version}`,
  body: `Notes for ${version}`,
  html_url: `https://github.com/zachddraper/Reviewist/releases/tag/v${version}`,
  assets: [{ name: `reviewist-${version}.tgz`, browser_download_url: `https://github.com/zachddraper/Reviewist/releases/download/v${version}/reviewist-${version}.tgz` }],
  ...extra,
});

test("versions compare by number", () => {
  assert.deepEqual(parseVersion("v1.10.0"), [1, 10, 0]);
  assert.equal(parseVersion("1.0"), undefined);
  assert.ok(isNewer("1.10.0", "1.9.9"));
  assert.ok(!isNewer("1.0.0", "1.0.0"));
});

test("the newest published release with its package is the one offered", () => {
  const r = newestRelease([
    release("1.2.0", { draft: true }),
    release("1.1.5", { prerelease: true }),
    release("1.1.0"),
    release("1.0.1"),
    release("1.3.0", { assets: [] }),
    { tag_name: "nightly" },
  ]);
  assert.equal(r?.version, "1.1.0");
  assert.equal(r?.notes, "Notes for 1.1.0");
  assert.throws(() => newestRelease({ message: "rate limited" }));
});

test("a check remembers the release; Skip hides that version only", async () => {
  const db = openDatabase(":memory:");
  process.env.REVIEWIST_RELEASES_URL = await serveJson([release("1.1.0")]);
  assert.equal(await checkNow(db), undefined);
  assert.equal(offered(db, "1.0.0")?.version, "1.1.0");
  assert.equal(offered(db, "1.1.0"), undefined, "nothing newer than what runs");
  skip(db, "1.1.0");
  assert.equal(offered(db, "1.0.0"), undefined);
  process.env.REVIEWIST_RELEASES_URL = await serveJson([release("1.2.0")]);
  await checkNow(db);
  assert.equal(offered(db, "1.0.0")?.version, "1.2.0", "a newer release is offered again");
  process.env.REVIEWIST_RELEASES_URL = "http://127.0.0.1:1/";
  assert.match((await checkNow(db)) ?? "", /Couldn't check/);
  delete process.env.REVIEWIST_RELEASES_URL;
});

test("a support request has only the framework, its version and what notes miss", async () => {
  const request = { framework: "Vue", version: "3.5.1", missing: ["The component, file and line of the marked item"] };
  assert.equal(supportBody(request), "Framework: Vue\nVersion: 3.5.1\n\nNotes miss:\n- The component, file and line of the marked item");
  const url = new URL(supportIssueUrl(request));
  assert.equal(url.origin + url.pathname, "https://github.com/zachddraper/Reviewist/issues/new");
  assert.equal(url.searchParams.get("labels"), "add support");
  assert.equal(url.searchParams.get("title"), "Add support for Vue");

  process.env.REVIEWIST_ISSUES_SEARCH_URL = await serveJson({ items: [{ title: "Add support for Vue", html_url: "https://github.com/zachddraper/Reviewist/issues/7" }] });
  assert.deepEqual(await requestSupport(request), { existing: "https://github.com/zachddraper/Reviewist/issues/7", title: "Add support for Vue" });
  process.env.REVIEWIST_ISSUES_SEARCH_URL = await serveJson({ items: [] });
  assert.deepEqual(await requestSupport(request), { newIssue: supportIssueUrl(request) });
  delete process.env.REVIEWIST_ISSUES_SEARCH_URL;
});

/** An installed Reviewist whose command prints its version, and fails to start at 6.6.6. */
function fakeInstall(): { root: string; npm: string; log: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "rv-install-"));
  fs.mkdirSync(path.join(root, "dist", "app"), { recursive: true });
  fs.writeFileSync(path.join(root, "package.json"), JSON.stringify({ version: "1.0.0" }));
  fs.writeFileSync(
    path.join(root, "dist", "app", "cli.js"),
    `const v = JSON.parse(require("node:fs").readFileSync(${JSON.stringify(path.join(root, "package.json"))}, "utf8")).version;
if (v === "6.6.6") process.exit(1);
console.log(v);`,
  );
  fs.writeFileSync(path.join(root, "dist", "package.json"), JSON.stringify({ type: "commonjs" }));
  const log = path.join(root, "npm.log");
  const npm = path.join(root, "npm.mjs");
  fs.writeFileSync(
    npm,
    `import fs from "node:fs";
const url = process.argv.at(-1);
fs.appendFileSync(${JSON.stringify(log)}, url + "\\n");
const v = /reviewist-(.+)\\.tgz$/.exec(url)[1];
if (v === "7.7.7") { console.error("npm error 404 Not Found"); process.exit(1); }
fs.writeFileSync(${JSON.stringify(path.join(root, "package.json"))}, JSON.stringify({ version: v }));`,
  );
  return { root, npm, log };
}

test("Update installs the release and checks that it starts", async () => {
  const t = fakeInstall();
  process.env.REVIEWIST_NPM = t.npm;
  const r = await installRelease(t.root, "1.1.0", "https://example.invalid/reviewist-1.1.0.tgz");
  assert.deepEqual(r, { ok: true, text: "Updated Reviewist to 1.1.0.", version: "1.1.0" });
});

test("if the new version doesn't install or start, Update goes back to the one that was running", async () => {
  for (const bad of ["6.6.6", "7.7.7"]) {
    const t = fakeInstall();
    process.env.REVIEWIST_NPM = t.npm;
    const r = await installRelease(t.root, bad, `https://example.invalid/reviewist-${bad}.tgz`);
    assert.equal(r.ok, false);
    assert.equal(r.version, "1.0.0");
    assert.match(r.text, /back on 1\.0\.0/);
    assert.match(fs.readFileSync(t.log, "utf8"), /releases\/download\/v1\.0\.0\/reviewist-1\.0\.0\.tgz/);
  }
  delete process.env.REVIEWIST_NPM;
});
