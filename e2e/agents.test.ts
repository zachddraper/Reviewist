// Full flow from the plan's step 5: the agent is set up by command on the PC, a note is sent to
// Claude Code (a stand-in for `claude`) from the notes panel, its session shows in the note and
// under Sessions, and it comes back Ready to check.
// Runs the built CLI: npm run test:e2e.
import assert from "node:assert/strict";
import { type ChildProcess, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { type Browser, chromium, type Page } from "playwright";
import { type SampleApp, sampleApp } from "./helpers.ts";

const fake = fs.mkdtempSync(path.join(os.tmpdir(), "rv-e2e-claude-"));
const config = fs.mkdtempSync(path.join(os.tmpdir(), "rv-e2e-claude-config-"));
const fakeScript = fileURLToPath(new URL("../src/modules/agents/fake-claude.mjs", import.meta.url));
let app: SampleApp;
let dev: ChildProcess | undefined;
let browser: Browser;
let url: string;

before(async () => {
  process.env.FAKE_CLAUDE_DIR = fake;
  process.env.CLAUDE_CONFIG_DIR = config;
  if (process.platform === "win32") {
    const cmd = path.join(fake, "claude.cmd");
    fs.writeFileSync(cmd, `@"${process.execPath}" "${fakeScript}" %*\r\n`);
    process.env.REVIEWIST_CLAUDE = cmd;
  } else process.env.REVIEWIST_CLAUDE = fakeScript;
  app = await sampleApp();
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "start"], { cwd: app.dir });
  app.reviewist("connect", "--abbreviation", "AG", "--yes");
  // Trust the folder as Reviewist recorded it (on Windows, git's long form of the temp path).
  const projectDir = (JSON.parse(app.reviewist("apps", "--json")) as { projectDir: string }[])[0]?.projectDir as string;
  fs.writeFileSync(path.join(config, ".claude.json"), JSON.stringify({ projects: { [projectDir.replace(/\\/g, "/")]: { hasTrustDialogAccepted: true } } }));
  dev = await app.start();
  url = `http://127.0.0.1:${app.port}/`;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  dev?.kill("SIGTERM");
});

const overlay = (page: Page) => page.locator("reviewist-overlay");

test("a note sent to Claude Code from the notes panel comes back Ready to check", async () => {
  // Agents are set up on the PC, by command (decision 0018); the check says Claude trusts the folder.
  assert.match(app.reviewist("agents", "check", "--app", "AG"), /trust/i);
  app.reviewist("agents", "add", "Claude", "--type", "claude-code");
  const id = /Saved (AG-\d{6})/.exec(app.reviewist("note", "add", "--title", "Fix the heading"))?.[1];
  assert.ok(id);
  const page = await browser.newPage({ viewport: { width: 1300, height: 850 } });
  await page.goto(url);
  const o = overlay(page);
  await o.locator("button.button").click();
  await o.locator(".notes-pill").click();
  await o.locator(".row", { hasText: id }).click();
  const detail = o.locator(".detail");

  await detail.getByRole("button", { name: "Send to Claude" }).click();
  const card = detail.locator(".session");
  await card.getByText("Working").waitFor();
  const state = JSON.parse(fs.readFileSync(path.join(fake, "state.json"), "utf8")) as { sessions: Record<string, { state: string }>; calls: { args: string[] }[] };
  const bg = state.calls.find((c) => c.args[0] === "--bg");
  assert.ok(bg, "claude --bg ran");
  const name = bg.args[bg.args.indexOf("--name") + 1] as string;

  // What the session does: replies, marks the note Ready to check, and goes idle.
  app.reviewist("note", "reply", id, "--by", "Claude", "--text", "Made the heading smaller.");
  app.reviewist("note", "status", id, "Ready to check");
  state.sessions[name] = { state: "idle" };
  fs.writeFileSync(path.join(fake, "state.json"), JSON.stringify(state));

  await card.getByText("Finished").waitFor({ timeout: 20_000 });
  await card.getByRole("button", { name: "Open in Claude" }).waitFor();
  // A reply by the agent's name is the agent's, even without --agent, so it never shows as the developer's.
  assert.match(app.reviewist("note", "show", id), /-- Claude \(agent\)[^\n]*\nMade the heading smaller/);
  // The list follows: the note shows Ready to check, and its session is under Sessions.
  await o.locator(".back").click();
  await o.locator(".row", { hasText: id }).getByText("Ready to check").waitFor({ timeout: 10_000 });
  await o.locator(".tab", { hasText: "Sessions" }).click();
  await o.locator(".session-row", { hasText: id }).getByText("Finished").waitFor();
});
