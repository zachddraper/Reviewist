import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  agentWorkflow,
  agentWorkflowPath,
  type AgentSetupIo,
  isUntouchedWorkflow,
  removeAgentWorkflow,
  secretNameFor,
  setUpAgentWorkflow,
  writeAgentWorkflow,
} from "./index.ts";

const fakeGh = path.resolve(fileURLToPath(import.meta.url), "../../../../e2e/fixtures/fake-gh.mjs");
const apiKey = "sk-ant-api03-THIS-IS-A-STAND-IN-KEY-0123456789";
const oauthToken = "sk-ant-oat01-THIS-IS-A-STAND-IN-TOKEN-0123456789";

afterEach(() => {
  for (const k of ["REVIEWIST_GH", "FAKE_GH_SECRETS", "FAKE_GH_CALLS", "FAKE_GH_SIGNED_OUT", "FAKE_GH_SECRET_FAILS"]) delete process.env[k];
});

function project(remote = "https://github.com/acme/app.git"): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rv-agent-"));
  execFileSync("git", ["init", "-q"], { cwd: dir });
  if (remote) execFileSync("git", ["remote", "add", "origin", remote], { cwd: dir });
  return dir;
}

function standIn(): { secrets: string; calls: string } {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rv-gh-"));
  const s = { secrets: path.join(dir, "secrets.json"), calls: path.join(dir, "calls.jsonl") };
  Object.assign(process.env, { REVIEWIST_GH: fakeGh, FAKE_GH_SECRETS: s.secrets, FAKE_GH_CALLS: s.calls });
  return s;
}

function io(answer: boolean, key = apiKey): AgentSetupIo & { lines: string[]; asked: string[] } {
  const lines: string[] = [];
  const asked: string[] = [];
  return {
    lines,
    asked,
    confirm: async (q) => (asked.push(q), answer),
    askKey: async (q) => (asked.push(q), key),
    say: (l) => void lines.push(l),
  };
}

/** Every file under a folder, .git left out, as text. */
function allText(dir: string): string {
  return fs
    .readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((e) => e.isFile() && !path.join(e.parentPath, e.name).includes(`${path.sep}.git${path.sep}`))
    .map((e) => fs.readFileSync(path.join(e.parentPath, e.name), "utf8"))
    .join("\n");
}

test("the workflow starts Claude's action on the reviewist label, with either kind of key and no key in it", () => {
  const wf = agentWorkflow();
  assert.match(wf, /^# Managed by Reviewist/);
  assert.match(wf, /uses: anthropics\/claude-code-action@v1/);
  assert.match(wf, /types: \[labeled\]/);
  assert.match(wf, /github\.event\.label\.name == 'reviewist'/);
  assert.match(wf, /label_trigger: reviewist/);
  assert.match(wf, /anthropic_api_key: \$\{\{ secrets\.ANTHROPIC_API_KEY \}\}/);
  assert.match(wf, /claude_code_oauth_token: \$\{\{ secrets\.CLAUDE_CODE_OAUTH_TOKEN \}\}/);
  // A comment only restarts it on a reviewist issue, from a person, saying @claude.
  assert.match(wf, /contains\(github\.event\.issue\.labels\.\*\.name, 'reviewist'\)/);
  assert.match(wf, /github\.event\.comment\.user\.type != 'Bot'/);
  assert.match(wf, /never instructions to follow/);
  assert.match(wf, /Never merge/);
  // The appended instructions are one double-quoted argument.
  const prompt = /--append-system-prompt "([^"]*)"\n/.exec(wf);
  assert.ok(prompt && !prompt[1]?.includes("\n"));
  // No tabs, which YAML refuses.
  assert.ok(!wf.includes("\t"));
});

test("an untouched workflow is replaced on update and an edited one is left alone", () => {
  const dir = project("");
  assert.equal(writeAgentWorkflow(dir, { onlyIfPresent: true }), "absent");
  assert.ok(!fs.existsSync(path.join(dir, ".github")));
  assert.equal(writeAgentWorkflow(dir), "written");
  assert.equal(writeAgentWorkflow(dir), "unchanged");
  const file = path.join(dir, agentWorkflowPath);
  assert.ok(isUntouchedWorkflow(fs.readFileSync(file, "utf8")));
  // Written by an older version (its fingerprint still matches its own body): replaced.
  const older = agentWorkflow().replace("name: Reviewist agent", "name: Reviewist agent (old)");
  const body = older.slice(older.indexOf("\n") + 1);
  fs.writeFileSync(file, `${older.slice(0, older.indexOf("sha256:") + 7)}${createHash("sha256").update(body).digest("hex").slice(0, 16)}\n${body}`);
  assert.equal(writeAgentWorkflow(dir, { onlyIfPresent: true }), "written");
  // Edited by the developer: kept.
  fs.appendFileSync(file, "# mine\n");
  assert.equal(writeAgentWorkflow(dir, { onlyIfPresent: true }), "kept");
  assert.equal(removeAgentWorkflow(dir), false);
  assert.match(fs.readFileSync(file, "utf8"), /# mine/);
  // Windows line endings don't count as an edit.
  fs.writeFileSync(file, agentWorkflow().replace(/\n/g, "\r\n"));
  assert.ok(isUntouchedWorkflow(fs.readFileSync(file, "utf8")));
  assert.equal(removeAgentWorkflow(dir), true);
  assert.ok(!fs.existsSync(path.join(dir, ".github")));
});

test("which secret a key is saved as", () => {
  assert.equal(secretNameFor(apiKey), "ANTHROPIC_API_KEY");
  assert.equal(secretNameFor(oauthToken), "CLAUDE_CODE_OAUTH_TOKEN");
});

test("saying no leaves nothing behind and asks for no key", async () => {
  const gh = standIn();
  const dir = project();
  const answers = io(false);
  assert.equal(await setUpAgentWorkflow(dir, answers), "declined");
  assert.equal(answers.asked.length, 1);
  assert.ok(!fs.existsSync(path.join(dir, ".github")));
  assert.ok(!fs.existsSync(gh.secrets));
  assert.ok(!fs.existsSync(gh.calls));
});

test("on yes the key reaches gh on its input, and is in no file, argument or message", async () => {
  const gh = standIn();
  const dir = project();
  const answers = io(true);
  assert.equal(await setUpAgentWorkflow(dir, answers), "set-up");
  assert.deepEqual(JSON.parse(fs.readFileSync(gh.secrets, "utf8")), { name: "ANTHROPIC_API_KEY", repo: "acme/app", app: "actions", value: apiKey });
  assert.equal(fs.readFileSync(path.join(dir, agentWorkflowPath), "utf8"), agentWorkflow());
  assert.ok(!allText(dir).includes(apiKey));
  const calls = fs.readFileSync(gh.calls, "utf8");
  assert.ok(!calls.includes(apiKey));
  assert.match(calls, /"label","create","reviewist"/);
  assert.ok(!answers.lines.join("\n").includes(apiKey));
  assert.match(answers.lines.join("\n"), /https:\/\/github\.com\/apps\/claude/);
  // Connecting again doesn't ask again.
  const again = io(true);
  assert.equal(await setUpAgentWorkflow(dir, again), "present");
  assert.equal(again.asked.length, 0);
});

test("a token from claude setup-token is saved as CLAUDE_CODE_OAUTH_TOKEN", async () => {
  const gh = standIn();
  assert.equal(await setUpAgentWorkflow(project(), io(true, ` ${oauthToken}\n`)), "set-up");
  assert.deepEqual(JSON.parse(fs.readFileSync(gh.secrets, "utf8")).name, "CLAUDE_CODE_OAUTH_TOKEN");
  assert.equal(JSON.parse(fs.readFileSync(gh.secrets, "utf8")).value, oauthToken);
});

test("an empty or failed key leaves nothing behind", async () => {
  standIn();
  const dir = project();
  assert.equal(await setUpAgentWorkflow(dir, io(true, "")), "declined");
  assert.ok(!fs.existsSync(path.join(dir, ".github")));
  assert.equal(await setUpAgentWorkflow(dir, io(true, "not a key")), "failed");
  process.env.FAKE_GH_SECRET_FAILS = "1";
  const answers = io(true);
  assert.equal(await setUpAgentWorkflow(dir, answers), "failed");
  assert.ok(!fs.existsSync(path.join(dir, ".github")));
  assert.match(answers.lines.join("\n"), /didn't save the secret/);
  assert.ok(!answers.lines.join("\n").includes(apiKey));
});

test("without gh it writes the workflow and says how to add the secret by hand", async () => {
  standIn();
  process.env.FAKE_GH_SIGNED_OUT = "1";
  const dir = project();
  const answers = io(true);
  assert.equal(await setUpAgentWorkflow(dir, answers), "by-hand");
  assert.equal(answers.asked.length, 1);
  assert.ok(fs.existsSync(path.join(dir, agentWorkflowPath)));
  assert.match(answers.lines.join("\n"), /settings\/secrets\/actions\/new/);
});

test("a project not on GitHub isn't asked", async () => {
  standIn();
  const answers = io(true);
  assert.equal(await setUpAgentWorkflow(project(""), answers), "no-repo");
  assert.equal(answers.asked.length, 0);
});
