// v1.1 step 5, the Live tab: a report sent from a sample live app (the built feedback package,
// with a reviewer key) shows in the dev notes panel's Live window (decision 0036); a public reply reaches the user's
// inbox and an internal one never does; Send to Claude gets a plan that waits for an OK, as an
// internal chat. On phone and desktop sizes. Runs the built package and CLI: npm run test:e2e.
import assert from "node:assert/strict";
import { type ChildProcess, execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { type Browser, chromium, type Page } from "playwright";
import type { FeedbackStore } from "../src/modules/feedback/index.ts";
import { freePort, root, type SampleApp, sampleApp } from "./helpers.ts";

const browserPart = path.join(root, "dist", "feedback", "index.js");
const serverPart = path.join(root, "dist", "feedback", "server.js");
const fake = fs.mkdtempSync(path.join(os.tmpdir(), "rv-e2e-live-"));
const config = fs.mkdtempSync(path.join(os.tmpdir(), "rv-e2e-live-config-"));
const fakeScript = fileURLToPath(new URL("../src/modules/agents/fake-claude.mjs", import.meta.url));

/** The live app's own database. */
const saved = new Map<string, Record<string, unknown>>();
const copy = <T>(v: T) => JSON.parse(JSON.stringify(v)) as T;
const store: FeedbackStore = {
  async create(report) {
    const id = String(saved.size + 1);
    saved.set(id, copy({ ...report, id }));
    return id;
  },
  async list(q) {
    return [...saved.values()].filter((r) => q.userId === undefined || (r.user as { id: string }).id === q.userId).map(copy);
  },
  async get(id) {
    return saved.has(id) ? copy(saved.get(id)) : undefined;
  },
  async reply(id, reply) {
    (saved.get(id)?.replies as unknown[]).push(copy(reply));
  },
  async setStatus(id, status) {
    (saved.get(id) as { status: string }).status = status;
  },
};

type ServerPart = { feedbackHandler(o: { store: FeedbackStore; reviewerKey: string; identify: (r: Request) => { id: string; name?: string } | null }): (r: Request) => Promise<Response> };
const livePage = `<!doctype html><html><head><title>Live</title></head><body><p>Live app</p>
<script type="module">import { createFeedback } from "/feedback.js"; window.fb = createFeedback(); window.ready = true;</script></body></html>`;

let liveServer: http.Server;
let liveUrl: string;
let app: SampleApp;
let dev: ChildProcess | undefined;
let browser: Browser;
let annPage: Page;

before(async () => {
  if (!fs.existsSync(serverPart)) throw new Error("Build first: npm run build");
  process.env.FAKE_CLAUDE_DIR = fake;
  process.env.FAKE_CLAUDE_ACT = "1";
  process.env.CLAUDE_CONFIG_DIR = config;
  if (process.platform === "win32") {
    const cmd = path.join(fake, "claude.cmd");
    fs.writeFileSync(cmd, `@"${process.execPath}" "${fakeScript}" %*\r\n`);
    process.env.REVIEWIST_CLAUDE = cmd;
  } else process.env.REVIEWIST_CLAUDE = fakeScript;

  app = await sampleApp();
  const key = app.reviewist("live", "key").split("\n")[0]?.trim() as string;
  assert.match(key, /^rvk_/);
  const { feedbackHandler } = (await import(pathToFileURL(serverPart).href)) as ServerPart;
  const handler = feedbackHandler({ store, reviewerKey: key, identify: (r) => (/\buser=ann\b/.test(r.headers.get("cookie") ?? "") ? { id: "ann", name: "Ann" } : null) });
  const port = await freePort();
  liveServer = http.createServer((req, res) => {
    const u = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
    if (u.pathname === "/feedback.js") {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      return void res.end(fs.readFileSync(browserPart));
    }
    if (u.pathname === "/api/feedback") {
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c));
      req.on("end", async () => {
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
        const body = chunks.length ? Buffer.concat(chunks) : undefined;
        const r = await handler(new Request(u, { method: req.method ?? "GET", headers, ...(body && req.method !== "GET" ? { body } : {}) }));
        res.writeHead(r.status, Object.fromEntries(r.headers));
        res.end(Buffer.from(await r.arrayBuffer()));
      });
      return;
    }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    res.end(livePage);
  });
  await new Promise<void>((ok) => liveServer.listen(port, "127.0.0.1", ok));
  liveUrl = `http://127.0.0.1:${port}/`;

  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "--allow-empty", "-m", "start"], { cwd: app.dir });
  app.reviewist("connect", "--abbreviation", "LV", "--yes");
  const projectDir = (JSON.parse(app.reviewist("apps", "--json")) as { projectDir: string }[])[0]?.projectDir as string;
  fs.writeFileSync(path.join(config, ".claude.json"), JSON.stringify({ projects: { [projectDir.replace(/\\/g, "/")]: { hasTrustDialogAccepted: true } } }));
  app.reviewist("agents", "add", "Claude", "--type", "claude-code");
  // Async: the live app answers from this same process.
  const set = await promisify(execFile)(process.execPath, [path.join(root, "dist", "app", "cli.js"), "live", "set", `${liveUrl}api/feedback`, "--key", key], { cwd: app.dir, env: app.env });
  assert.match(set.stdout, /It answered: 0 reports/);
  assert.ok(!fs.readFileSync(path.join(app.dir, "package.json"), "utf8").includes(key), "the key is never in the project");
  dev = await app.start();
  browser = await chromium.launch({ args: ["--proxy-server=direct://", "--proxy-bypass-list=*"] });

  const ctx = await browser.newContext();
  await ctx.addCookies([{ name: "user", value: "ann", url: liveUrl }]);
  annPage = await ctx.newPage();
  await annPage.goto(liveUrl);
  await annPage.waitForFunction("window.ready === true");
});

after(async () => {
  await browser?.close();
  dev?.kill("SIGTERM");
  liveServer?.closeAllConnections();
  liveServer?.close();
});

/** Ann's own inbox in the live app, as the package gives it. */
const annInbox = () => annPage.evaluate("window.fb.mine()") as Promise<{ id: string; status: string; replies: { text: string; visibility: string }[] }[]>;
const shots = process.env.LIVE_SHOTS;

for (const size of [
  { name: "desktop", viewport: { width: 1300, height: 850 } },
  { name: "phone", viewport: { width: 390, height: 844 } },
]) {
  test(`${size.name}: a live report shows in the Live tab; public replies reach its user, internal ones and Claude's chat never do`, async () => {
    const text = `The save button does nothing (${size.name})`;
    const sent = (await annPage.evaluate(`window.fb.capture({ screenshot: false }).then((c) => window.fb.send({ kind: "bug", text: ${JSON.stringify(text)}, capture: c }))`)) as { id: string };
    const page = await browser.newPage({ viewport: size.viewport });
    await page.goto(`http://127.0.0.1:${app.port}/`);
    const o = page.locator("reviewist-overlay");
    await o.locator("button.button").click();
    await o.locator(".notes-pill").click();
    await o.locator(".win-tabs").getByRole("button", { name: "Live" }).click();
    await o.locator(".live-source").getByRole("button", { name: "Refresh" }).click();
    await o.locator(".row", { hasText: text }).click();
    const detail = o.locator(".detail");
    await detail.getByText("Ann sees: New").waitFor();

    // A public reply reaches Ann's inbox; an internal one doesn't.
    await detail.getByRole("radio", { name: "Reply to Ann" }).click();
    await detail.locator("textarea").fill("Thanks, we're on it.");
    await detail.getByRole("button", { name: "Reply to Ann" }).last().click();
    await detail.locator(".reply", { hasText: "Thanks, we're on it." }).waitFor();
    await detail.getByRole("radio", { name: "Internal" }).click();
    // Shift+Enter is a new line and Enter sends.
    await detail.locator("textarea").fill("Probably");
    await detail.locator("textarea").press("Shift+Enter");
    await detail.locator("textarea").pressSequentially("the save handler.");
    await detail.locator("textarea").press("Enter");
    await detail.locator(".reply", { hasText: "Probably the save handler." }).locator(".chip.internal").waitFor();

    // Send to Claude: it marks the report in progress and asks with its plan, internally.
    await detail.getByRole("button", { name: "Send to Claude" }).click();
    const asks = detail.locator(".reply.asks");
    await asks.getByText("OK to go ahead?").waitFor({ timeout: 25_000 });
    await detail.locator(".chip.s-needs-you").waitFor({ timeout: 10_000 });
    if (shots) await page.screenshot({ path: path.join(shots, `live-needs-you-${size.name}.png`) });
    await detail.getByRole("button", { name: "OK, go ahead" }).click();
    await detail.getByText("Done: the footer row wraps now").waitFor({ timeout: 25_000 });
    await detail.locator(".chip.s-ready-to-check").waitFor({ timeout: 10_000 });
    if (shots) await page.screenshot({ path: path.join(shots, `live-done-${size.name}.png`) });

    const mine = (await annInbox()).find((r) => r.id === sent.id);
    assert.ok(mine);
    assert.deepEqual(mine.replies.map((r) => r.text), ["Thanks, we're on it."], "only the public reply reaches Ann");
    assert.equal(mine.status, "Fixed", "Ready to check shows as Fixed to its user");
    await page.close();
  });
}

// Dev and Live windows (decision 0036, step 4): switching by click and by Tab, Tab while typing, the
// Live marker, the window remembered, marking in Live landing in the live app's store, and Archive.
for (const size of [
  { name: "desktop", viewport: { width: 1300, height: 850 } },
  { name: "phone", viewport: { width: 390, height: 844 } },
]) {
  test(`${size.name}: Dev and Live windows; a note marked in Live goes to the live app`, async () => {
    const page = await browser.newPage({ viewport: size.viewport });
    await page.goto(`http://127.0.0.1:${app.port}/`);
    const o = page.locator("reviewist-overlay");
    const panel = o.locator(".panel");
    const wins = o.locator(".win-tabs");
    const shown = async () => (await wins.locator(".win.on").textContent())?.trim();
    const openPanel = async () => {
      await o.locator("button.button").click();
      await o.locator(".notes-pill").click();
      await panel.waitFor();
    };
    await openPanel();
    // Leave each run in Dev to start from.
    if ((await shown()) === "Live") await wins.getByRole("button", { name: "Dev" }).click();
    assert.equal(await shown(), "Dev");
    assert.equal(await o.locator(".live-label").count(), 0, "no LIVE label in Dev");
    assert.equal(await panel.evaluate((e) => e.classList.contains("live")), false);

    // By click: the LIVE label, the red edge and the red badge.
    await wins.getByRole("button", { name: "Live" }).click();
    await o.locator(".live-label", { hasText: "LIVE" }).waitFor();
    assert.equal(await page.evaluate("getComputedStyle(document.querySelector(\"reviewist-overlay\").shadowRoot.querySelector(\".panel\"), \"::after\").borderTopColor"), "rgb(220, 38, 38)");
    await o.locator("button.button.live").waitFor();
    await o.locator(".live-source").waitFor();
    if (shots) await page.screenshot({ path: path.join(shots, `windows-live-${size.name}.png`) });

    // Tab cycles Live → Dev → Live; Tab while typing in the search box works as usual.
    await page.keyboard.press("Tab");
    await o.locator("button.button:not(.live)").waitFor();
    assert.equal(await shown(), "Dev");
    if (shots) await page.screenshot({ path: path.join(shots, `windows-dev-${size.name}.png`) });
    await o.locator("input.search").click();
    await page.keyboard.press("Tab");
    assert.equal(await shown(), "Dev", "Tab in a box doesn't switch");
    await o.locator("input.search").evaluate((e) => (e as unknown as { blur(): void }).blur());
    await page.keyboard.press("Tab");
    await o.locator(".live-label").waitFor();

    // The window is remembered: closed and opened again, it's still Live.
    await o.getByRole("button", { name: "Close notes" }).click();
    await panel.waitFor({ state: "detached" });
    await page.reload();
    await o.locator("button.button.live").waitFor();
    await openPanel();
    assert.equal(await shown(), "Live");

    // Marking in Live: the badge goes red while marking, and the note lands in the live app's store.
    await o.getByRole("button", { name: "Close notes" }).click();
    await o.locator("button.button").click();
    await o.locator("button.button.live.active").waitFor();
    const title = await page.locator("#title").boundingBox();
    assert.ok(title);
    await page.mouse.click(title.x + 5, title.y + 5);
    const words = `Badge covers the Pay button (${size.name})`;
    await o.locator("textarea").fill(words);
    await o.locator(".tags button", { hasText: "Bug" }).click();
    await o.locator(".save").click();
    const toast = (await o.locator(".toast").textContent()) ?? "";
    const id = /Saved to Live as report (\S+)\./.exec(toast)?.[1];
    assert.ok(id, `toast: ${toast}`);
    const kept = saved.get(id) as { from: string; kind: string; text: string; html?: string };
    assert.equal(kept.from, "developer");
    assert.equal(kept.kind, "bug");
    assert.equal(kept.text, words);
    assert.match(kept.html ?? "", /Plain app/, "it keeps the marked HTML");
    assert.deepEqual(fs.readdirSync(path.join(app.dir, "reviewist")).filter((f) => /^LV-\d/.test(f)), [], "nothing saved in Dev");

    // It shows in Live's Open; Archive moves it to Archived, Reopen brings it back.
    await openPanel();
    await o.locator(".live-source").getByRole("button", { name: "Refresh" }).click();
    await o.locator(".row", { hasText: words }).click();
    const detail = o.locator(".detail");
    await detail.getByRole("button", { name: "Archive" }).click();
    await o.locator(".toast", { hasText: `Archived report ${id}` }).waitFor();
    assert.equal((saved.get(id) as { status: string }).status, "Closed");
    await o.getByRole("tab", { name: /Archived/ }).click();
    await o.locator(".row", { hasText: words }).click();
    await detail.getByRole("button", { name: "Reopen" }).click();
    await o.locator(".toast", { hasText: "is New again" }).waitFor();
    assert.equal((saved.get(id) as { status: string }).status, "New");

    // Back to Dev for the next run.
    await wins.getByRole("button", { name: "Dev" }).click();
    await o.locator("button.button:not(.live)").waitFor();
    await page.close();
  });
}

test("Live before it's set up says what to run, and a mark in Live isn't kept to retry", async () => {
  app.reviewist("live", "forget");
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(`http://127.0.0.1:${app.port}/`);
  const o = page.locator("reviewist-overlay");
  await o.locator("button.button").click();
  await o.locator(".notes-pill").click();
  await o.locator(".win-tabs").getByRole("button", { name: "Live" }).click();
  await o.locator(".live-unset", { hasText: "Live isn't set up yet" }).waitFor();
  assert.equal(await o.locator(".live-unset .command").textContent(), "reviewist live set");
  assert.equal(await o.locator("input.search").isVisible(), false);
  if (shots) await page.screenshot({ path: path.join(shots, "windows-unset-phone.png") });
  await o.getByRole("button", { name: "Close notes" }).click();
  await o.locator("button.button").click();
  const title = await page.locator("#title").boundingBox();
  assert.ok(title);
  await page.mouse.click(title.x + 5, title.y + 5);
  await o.locator("textarea").fill("Goes nowhere yet");
  await o.locator(".save").click();
  await o.locator(".sheet .error, .error", { hasText: "Live isn't set up yet" }).first().waitFor();
  await page.close();
});
