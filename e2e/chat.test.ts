// v1.1 step 4, chat in the note: a note sent to a stand-in Claude from the notes panel gets a plan
// that asks, shows Needs you on the note and the badge, resumes on "OK, go ahead" and ends Ready to
// check, on phone and desktop sizes. The stand-in runs the Reviewist commands its prompt names.
// Runs the built CLI: npm run test:e2e.
import assert from "node:assert/strict";
import { type ChildProcess, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { type Browser, chromium } from "playwright";
import { type SampleApp, sampleApp } from "./helpers.ts";

const fake = fs.mkdtempSync(path.join(os.tmpdir(), "rv-e2e-chat-"));
const config = fs.mkdtempSync(path.join(os.tmpdir(), "rv-e2e-chat-config-"));
const fakeScript = fileURLToPath(new URL("../src/modules/agents/fake-claude.mjs", import.meta.url));
let app: SampleApp;
let dev: ChildProcess | undefined;
let browser: Browser;
let url: string;

before(async () => {
  process.env.FAKE_CLAUDE_DIR = fake;
  process.env.FAKE_CLAUDE_ACT = "1";
  process.env.CLAUDE_CONFIG_DIR = config;
  if (process.platform === "win32") {
    const cmd = path.join(fake, "claude.cmd");
    fs.writeFileSync(cmd, `@"${process.execPath}" "${fakeScript}" %*\r\n`);
    process.env.REVIEWIST_CLAUDE = cmd;
  } else process.env.REVIEWIST_CLAUDE = fakeScript;
  app = await sampleApp();
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "start"], { cwd: app.dir });
  app.reviewist("connect", "--abbreviation", "CH", "--yes");
  const projectDir = (JSON.parse(app.reviewist("apps", "--json")) as { projectDir: string }[])[0]?.projectDir as string;
  fs.writeFileSync(path.join(config, ".claude.json"), JSON.stringify({ projects: { [projectDir.replace(/\\/g, "/")]: { hasTrustDialogAccepted: true } } }));
  app.reviewist("agents", "add", "Claude", "--type", "claude-code");
  dev = await app.start();
  url = `http://127.0.0.1:${app.port}/`;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  dev?.kill("SIGTERM");
});

const shots = process.env.CHAT_SHOTS;

for (const size of [
  { name: "desktop", viewport: { width: 1300, height: 850 } },
  { name: "phone", viewport: { width: 390, height: 844 } },
]) {
  test(`${size.name}: Claude posts a plan, waits as Needs you, resumes on OK and ends Ready to check`, async () => {
    const id = /Saved (CH-\d{6})/.exec(app.reviewist("note", "add", "--title", `Footer links overlap (${size.name})`, "--tag", "Bug"))?.[1];
    assert.ok(id);
    const page = await browser.newPage({ viewport: size.viewport });
    await page.goto(url);
    const o = page.locator("reviewist-overlay");
    await o.locator("button.button").click();
    await o.locator(".notes-pill").click();
    await o.locator(".row", { hasText: id }).click();
    const detail = o.locator(".detail");
    await detail.getByRole("button", { name: "Send to Claude" }).click();

    // The plan arrives in the chat as a question; the note, its row and the badge say Needs you.
    const asks = detail.locator(".reply.asks");
    await asks.getByText("OK to go ahead?").waitFor({ timeout: 20_000 });
    await asks.getByText("Waiting for your OK").waitFor();
    await detail.locator(".chip.s-needs-you", { hasText: "Needs you" }).waitFor();
    await detail.getByText("Chat with Claude").waitFor();
    await detail.locator(".session").getByText("Needs you").waitFor({ timeout: 20_000 });
    await o.locator(".notes-pill .n.needs").waitFor({ timeout: 10_000 });
    assert.match(app.reviewist("note", "show", id), /Claude \(agent\)[^\n]*asks/);
    if (shots) await page.screenshot({ path: path.join(shots, `chat-needs-you-${size.name}.png`) });

    // OK resumes the same session, which fixes, replies and marks the note ready.
    await detail.getByRole("button", { name: "OK, go ahead" }).click();
    await detail.getByText("Done: the footer row wraps now").waitFor({ timeout: 20_000 });
    await detail.locator(".chip.s-ready-to-check").waitFor();
    assert.equal(await detail.locator(".reply.asks").count(), 0, "nothing waits any more");
    await detail.locator(".session").getByText("Finished").waitFor({ timeout: 20_000 });
    const state = JSON.parse(fs.readFileSync(path.join(fake, "state.json"), "utf8")) as { calls: { args: string[] }[] };
    assert.ok(state.calls.some((c) => c.args[0] === "--resume"), "claude --resume ran");
    if (shots) await page.screenshot({ path: path.join(shots, `chat-done-${size.name}.png`) });

    // Back on the page: the badge has no Needs you left.
    await o.locator(".panel .icon[aria-label='Close notes']").click();
    await page.waitForTimeout(500);
    assert.equal(await o.locator(".tally.needs, .dot.needs").count(), 0);
    await page.close();
  });
}

test("an agent's reply shows its before and after screenshots, and a click opens one (decision 0034)", async () => {
  const id = /Saved (CH-\d{6})/.exec(app.reviewist("note", "add", "--title", "Header logo is blurry", "--tag", "Bug"))?.[1];
  assert.ok(id);
  const page = await browser.newPage({ viewport: { width: 1300, height: 850 } });
  await page.goto(url);
  const pics = fs.mkdtempSync(path.join(os.tmpdir(), "rv-e2e-shots-"));
  await page.screenshot({ path: path.join(pics, "before.png"), clip: { x: 0, y: 0, width: 600, height: 300 } });
  await page.screenshot({ path: path.join(pics, "after.png"), clip: { x: 0, y: 300, width: 600, height: 300 } });
  app.reviewist("note", "reply", id, "--by", "Claude", "--agent", "--text", "Cause: the logo was scaled up.", "--screenshot", path.join(pics, "before.png"), "--screenshot", path.join(pics, "after.png"));
  assert.match(fs.readFileSync(path.join(app.dir, "reviewist", id, "NOTE.md"), "utf8"), /#### Screenshots\n\n!\[Before\]\(reply-1\.png\)\n!\[After\]\(reply-2\.png\)/);

  const o = page.locator("reviewist-overlay");
  await o.locator("button.button").click();
  await o.locator(".notes-pill").click();
  await o.locator(".row", { hasText: id }).click();
  const shots = o.locator(".detail .reply.agent .shots figure");
  await shots.nth(1).locator("img").waitFor();
  assert.deepEqual(await shots.locator("figcaption").allTextContents(), ["Before", "After"]);
  type Picture = { naturalWidth: number; decode: () => Promise<void> };
  for (const img of await shots.locator("img").all()) {
    const width = await img.evaluate(async (i) => {
      const pic = i as unknown as Picture;
      await pic.decode();
      return pic.naturalWidth;
    });
    assert.ok(width > 0, "the picture loads");
  }
  if (process.env.CHAT_SHOTS) await page.screenshot({ path: path.join(process.env.CHAT_SHOTS, "chat-reply-screenshots-desktop.png") });
  await shots.first().locator("img").click();
  await o.locator(".rv-lightbox img").waitFor({ timeout: 5000 });
  await page.close();
});
