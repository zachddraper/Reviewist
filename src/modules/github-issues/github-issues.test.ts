import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import type { Note } from "../notes/index.ts";
import { createWithGh, ghState, issueBody, issueTitle, newIssueUrl, parseGithubRemote } from "./index.ts";

const fakeGh = path.resolve(fileURLToPath(import.meta.url), "../../../../e2e/fixtures/fake-gh.mjs");

const note: Note = {
  id: "FB-000042",
  title: "Save does nothing",
  status: "New",
  tags: ["Bug"],
  text: "Tapped Save twice.\n## Not a heading of ours",
  page: "/account",
  device: "iPhone, Safari 27.2, 390x844",
  appVersion: "1.2.0",
  commit: "abc1234",
  codeLocation: "Component: SaveButton\nFile: src/save.tsx, line 4",
  snippet: "const a = ```x```;",
  snippetLanguage: "tsx",
  html: '<input type="text" value="private">',
  error: "TypeError: x is undefined\n    at save (src/save.tsx:4)",
  screenshot: "screenshot.jpg",
  replies: [],
  folder: "/tmp/x",
  archived: false,
};

after(() => {
  delete process.env.REVIEWIST_GH;
  delete process.env.FAKE_GH_SIGNED_OUT;
  delete process.env.FAKE_GH_LOG;
});

test("finds the GitHub repository in a remote address", () => {
  assert.equal(parseGithubRemote("https://github.com/acme/my-app.git"), "acme/my-app");
  assert.equal(parseGithubRemote("https://token@github.com/acme/my.app"), "acme/my.app");
  assert.equal(parseGithubRemote("git@github.com:acme/my-app.git"), "acme/my-app");
  assert.equal(parseGithubRemote("ssh://git@github.com/acme/my-app"), "acme/my-app");
  assert.equal(parseGithubRemote("https://gitlab.com/acme/my-app.git"), undefined);
  assert.equal(parseGithubRemote("https://github.com/acme"), undefined);
});

test("the suggested issue has the note, where, error, code and snippet, but never the marked HTML", () => {
  assert.equal(issueTitle(note), "Save does nothing");
  const body = issueBody(note);
  for (const part of ["Tapped Save twice.", "- Page: `/account`", "- Device: iPhone", "- Version: 1.2.0", "- Commit: abc1234", "TypeError: x is undefined", "File: src/save.tsx, line 4", "```tsx", "screenshot.jpg", "FB-000042"]) {
    assert.ok(body.includes(part), `body has ${part}`);
  }
  assert.ok(!body.includes("private"), "no marked HTML");
  // The snippet's own backticks can't end its fence.
  assert.ok(body.includes("````tsx\nconst a = ```x```;\n````"));
});

test("GitHub's new issue page is filled in, with a long body cut to fit", () => {
  const short = new URL(newIssueUrl("acme/app", "Title & more", "Body", "FB-000001"));
  assert.equal(short.origin + short.pathname, "https://github.com/acme/app/issues/new");
  assert.equal(short.searchParams.get("title"), "Title & more");
  assert.equal(short.searchParams.get("body"), "Body");
  assert.equal(short.searchParams.get("labels"), "reviewist");
  const long = new URL(newIssueUrl("acme/app", "T", "x".repeat(20_000), "FB-000001"));
  const body = long.searchParams.get("body") ?? "";
  assert.ok(body.length < 6200);
  assert.match(body, /reviewist\/FB-000001\/NOTE\.md/);
});

test("posts with GitHub's command-line tool, only when it's signed in", async () => {
  process.env.REVIEWIST_GH = fakeGh;
  const log = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "rv-gh-")), "log.json");
  process.env.FAKE_GH_LOG = log;
  assert.equal(await ghState(), "ready");
  const url = await createWithGh("acme/app", "A title", "A body with `ticks` and \"quotes\"", os.tmpdir());
  assert.equal(url, "https://github.com/acme/app/issues/12");
  assert.deepEqual(JSON.parse(fs.readFileSync(log, "utf8")), { repo: "acme/app", title: "A title", body: "A body with `ticks` and \"quotes\"", label: "reviewist" });
  // Without permission to make the label, the issue still goes, unlabelled.
  process.env.FAKE_GH_NO_LABEL = "1";
  await createWithGh("acme/app", "A title", "B", os.tmpdir());
  assert.equal(JSON.parse(fs.readFileSync(log, "utf8")).label, undefined);
  delete process.env.FAKE_GH_NO_LABEL;
  process.env.FAKE_GH_SIGNED_OUT = "1";
  assert.equal(await ghState(), "signed-out");
});
