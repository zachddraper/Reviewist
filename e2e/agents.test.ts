// Full flow from the plan's step 5: on the PC, a note is sent to Claude Code (a stand-in for
// `claude`), its session shows in the inbox, and it comes back Ready to check.
// Runs the built CLI: npm run test:e2e.
import assert from "node:assert/strict";
import { type ChildProcess, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { type Browser, chromium } from "playwright";
import { freePort, type SampleApp, sampleApp } from "./helpers.ts";

const fake = fs.mkdtempSync(path.join(os.tmpdir(), "rv-e2e-claude-"));
const config = fs.mkdtempSync(path.join(os.tmpdir(), "rv-e2e-claude-config-"));
const fakeScript = fileURLToPath(new URL("../src/modules/agents/fake-claude.mjs", import.meta.url));
let app: SampleApp;
let dev: ChildProcess | undefined;
let browser: Browser;
let inboxUrl: string;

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
  const port = await freePort();
  app.reviewist("settings", "set", "inbox.port", String(port));
  inboxUrl = `http://localhost:${port}/`;
  dev = await app.start();
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  dev?.kill("SIGTERM");
});

test("a note sent to Claude Code from the inbox comes back Ready to check", async () => {
  const id = /Saved (AG-\d{6})/.exec(app.reviewist("note", "add", "--title", "Fix the heading"))?.[1];
  assert.ok(id);
  const page = await browser.newPage();
  await page.goto(inboxUrl);
  await page.getByText("Fix the heading").click();
  const detail = page.locator(".detail");

  // No agent yet: set one up from the note.
  await detail.getByRole("button", { name: "Set up an agent" }).click();
  const dialog = page.getByRole("dialog", { name: "Set up an agent" });
  await dialog.getByText("Claude trusts").waitFor();
  await dialog.getByRole("button", { name: "Add agent" }).click();
  await dialog.waitFor({ state: "detached" });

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
  await detail.locator(".detail-head .pill").getByText("Ready to check").waitFor();
  assert.match(app.reviewist("note", "show", id), /Made the heading smaller/);
  await page.getByRole("tab", { name: /Agents/ }).click();
  await page.locator("table.runs").getByText(id).waitFor();
});
