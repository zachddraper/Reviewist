// Decision 0025: updating never needs cleaning up. A project connected with the previous release
// (the real published package), with a note in it, is run with this version: the database moves
// on by itself, the old note still reads and takes new replies, Reviewist's managed files appear
// or update, and nothing else is added. Disconnecting then leaves the app exactly as it was before
// connect, apart from the notes folder, which is the developer's data. Runs the built CLI and
// downloads the previous release from GitHub once: npm run test:e2e.
import assert from "node:assert/strict";
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { gunzipSync } from "node:zlib";
import { cli, getPage, root, type SampleApp, sampleApp, waitFor } from "./helpers.ts";

/** The release this one updates from. */
const previous = "1.0.0";
const previousUrl = `https://github.com/zachddraper/Reviewist/releases/download/v${previous}/reviewist-${previous}.tgz`;

/** Unpacks an npm package (a gzipped tar with everything under package/) into `dir`. */
function unpack(tgz: Buffer, dir: string): void {
  const tar = gunzipSync(tgz);
  const text = (from: number, length: number) => tar.subarray(from, from + length).toString("utf8").replace(/\0.*$/s, "");
  for (let at = 0; at + 512 <= tar.length; ) {
    const name = text(at, 100);
    if (!name) break;
    const prefix = text(at + 345, 155);
    const size = Number.parseInt(text(at + 124, 12).trim() || "0", 8);
    const type = text(at + 156, 1);
    const relative = path.normalize((prefix ? `${prefix}/${name}` : name).replace(/^package\//, ""));
    if ((type === "0" || type === "") && !relative.startsWith("..") && !path.isAbsolute(relative)) {
      const file = path.join(dir, relative);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, tar.subarray(at + 512, at + 512 + size));
    }
    at += 512 + Math.ceil(size / 512) * 512;
  }
}

/** The previous release, installed in a folder of its own, using this checkout's dependencies. */
async function previousRelease(): Promise<string> {
  const cache = path.join(os.tmpdir(), `reviewist-${previous}.tgz`);
  if (!fs.existsSync(cache)) {
    const res = await fetch(previousUrl);
    if (!res.ok) throw new Error(`Downloading ${previousUrl} answered ${res.status}`);
    fs.writeFileSync(cache, Buffer.from(await res.arrayBuffer()));
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rv-e2e-previous-"));
  unpack(fs.readFileSync(cache), dir);
  fs.symlinkSync(path.join(root, "node_modules"), path.join(dir, "node_modules"), "junction");
  return path.join(dir, "dist", "app", "cli.js");
}

/** Every file in the app (git's own folder aside), with its content. */
function snapshot(dir: string): Map<string, string> {
  const files = new Map<string, string>();
  const walk = (folder: string) => {
    for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name);
      const rel = path.relative(dir, full).split(path.sep).join("/");
      if (rel === ".git") continue;
      if (entry.isDirectory()) walk(full);
      else files.set(rel, fs.readFileSync(full, "utf8"));
    }
  };
  walk(dir);
  return files;
}

let app: SampleApp;
let dev: ChildProcess | undefined;
let output = "";

before(async () => {
  app = await sampleApp({ cli: await previousRelease() });
});

after(() => {
  dev?.kill("SIGTERM");
  dev?.stdout?.destroy();
  dev?.stderr?.destroy();
});

test(`a project connected with ${previous} updates with nothing to clean up, and disconnecting leaves only its notes`, async () => {
  const untouched = snapshot(app.dir);
  assert.equal(app.reviewist("--version").trim(), previous);
  app.reviewist("connect", "--abbreviation", "UP", "--yes");
  app.reviewist("note", "add", "--title", "Total is cut off", "--tag", "Bug", "--page", "/", "--text", "Written before the update");
  const connected = snapshot(app.dir);
  const note = [...connected.keys()].find((f) => /^reviewist\/UP-0+1[^/]*\/NOTE\.md$/.test(f));
  assert.ok(note, `no note file in ${[...connected.keys()].join(", ")}`);

  // This version, on the same project and Reviewist home.
  const now = (...args: string[]) => execFileSync(process.execPath, [cli, ...args], { cwd: app.dir, env: app.env, encoding: "utf8" });
  assert.notEqual(now("--version").trim(), previous);
  dev = spawn(process.execPath, [cli, "dev", "--", "node", "server.mjs", "--port", String(app.port)], { cwd: app.dir, env: app.env, stdio: "pipe" });
  dev.stdout?.on("data", (c: Buffer) => (output += c.toString("utf8")));
  dev.stderr?.on("data", (c: Buffer) => (output += c.toString("utf8")));
  await waitFor(async () => {
    if (!(await getPage(app.port)).includes("<title>Plain")) throw new Error(`not up yet:\n${output}`);
  }, 30_000);
  assert.doesNotMatch(output, /error|migrat/i, "starting after the update needs nothing done by hand");

  // The old note reads, and takes a reply that only this version writes.
  assert.match(now("note", "list"), /UP-0+1/);
  assert.match(now("note", "show", "UP-1"), /Written before the update/);
  now("note", "reply", "UP-1", "--by", "Claude", "--agent", "--ask", "--text", "Found it. OK to fix?");
  const shown = now("note", "show", "UP-1");
  assert.match(shown, /Written before the update[\s\S]*OK to fix\?/);

  // What this version added to the project: only its managed README in the notes folder, and the
  // note it upgraded. No agent workflow, since nobody asked for one; package.json is as connected.
  const updated = snapshot(app.dir);
  const added = [...updated.keys()].filter((f) => !connected.has(f));
  assert.deepEqual(added, ["reviewist/README.md"]);
  assert.match(updated.get("reviewist/README.md") ?? "", /^<!-- Made by Reviewist/);
  assert.doesNotMatch(connected.get(note) ?? "", /^format:/m, "the previous release wrote the first note format");
  assert.match(updated.get(note) ?? "", /^format: 2$/m, "the note moved to the new format when the reply was written");
  for (const [file, content] of connected) {
    if (file === note) continue;
    assert.equal(updated.get(file), content, `${file} changed in the update`);
  }

  dev.kill("SIGTERM");
  await new Promise((r) => setTimeout(r, 500));
  now("disconnect", "--yes");
  assert.doesNotMatch(now("apps"), /UP/);

  // Back to the app as it was, byte for byte, plus the notes folder (kept unless the developer
  // types the note count to delete it).
  const disconnected = snapshot(app.dir);
  for (const [file, content] of untouched) assert.equal(disconnected.get(file), content, `${file} isn't as it was before connect`);
  const left = [...disconnected.keys()].filter((f) => !untouched.has(f));
  assert.ok(left.length > 0 && left.every((f) => f.startsWith("reviewist/")), `left behind: ${left.join(", ")}`);
});

