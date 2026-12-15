// Full flow for step 6: a Next.js error offered as a bug and saved with its error, file and
// line; marking Next.js's Issues pill; and a GitHub issue made from the note in the notes panel,
// posted through a stand-in for GitHub's command-line tool. The plain app pretends to be
// Next.js, with a stand-in for its dev tools. Runs the built CLI: npm run test:e2e.
import assert from "node:assert/strict";
import { type ChildProcess, execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { type Browser, chromium, type Page } from "playwright";
import { root, type SampleApp, sampleApp, waitFor } from "./helpers.ts";

let app: SampleApp;
let dev: ChildProcess | undefined;
let browser: Browser;
let url: string;
const ghLog = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "rv-gh-")), "log.json");

before(async () => {
  app = await sampleApp();
  app.reviewist("connect", "--abbreviation", "PA", "--yes");
  execFileSync("git", ["remote", "add", "origin", "https://github.com/acme/plain-app.git"], { cwd: app.dir });
  Object.assign(app.env, { REVIEWIST_GH: path.join(root, "e2e", "fixtures", "fake-gh.mjs"), FAKE_GH_LOG: ghLog });
  dev = await app.start();
  url = `http://127.0.0.1:${app.port}/`;
  browser = await chromium.launch({ args: ["--proxy-server=direct://", "--proxy-bypass-list=*"] });
});

after(async () => {
  await browser?.close();
  dev?.kill("SIGTERM");
});

const overlay = (page: Page) => page.locator("reviewist-overlay");

/** Opens the app as Next.js, with a stand-in for its badge, Issues pill and error popup. */
async function asNext(page: Page) {
  await page.route("**/__reviewist/overlay.js*", async (r) => {
    const res = await r.fetch();
    await r.fulfill({ response: res, body: (await res.text()).replace(/"profile":"\w+"/, '"profile":"nextjs"') });
  });
  await page.goto(url);
  await page.evaluate(`{
    const portal = document.createElement("nextjs-portal");
    const shadow = portal.attachShadow({ mode: "open" });
    shadow.innerHTML = '<div data-next-badge style="position:fixed;bottom:20px;left:20px;height:36px;display:flex;gap:2px;background:#222;border-radius:18px">' +
      '<button id="next-logo" data-next-mark style="width:32px;height:32px;margin:2px;border-radius:50%"></button>' +
      '<div data-issues style="width:87px;height:32px;background:#c00"><span data-issues-count>0</span></div></div>';
    document.body.append(portal);
  }`);
}

/** What Next.js does with a new error: counts it and shows it in its popup. */
const throwError = (page: Page, message: string) =>
  page.evaluate(`{
    setTimeout(() => { throw new Error(${JSON.stringify(message)}); });
    const shadow = document.querySelector("nextjs-portal").shadowRoot;
    shadow.querySelector("[data-issues-count]").textContent = "1";
    const d = document.createElement("div");
    d.setAttribute("data-nextjs-dialog", "");
    d.style.cssText = "position:fixed;top:40px;left:40px;width:500px;height:200px;background:#fff";
    d.innerHTML = '<span id="nextjs__container_errors_label">Runtime Error</span><div id="nextjs__container_errors_desc"></div>' +
      '<div data-nextjs-codeframe><span data-text>server.mjs (5:1) @ Page</span></div>';
    d.querySelector("#nextjs__container_errors_desc").textContent = ${JSON.stringify(message)};
    shadow.append(d);
  }`);

const noteFile = (id: string) => fs.readFileSync(path.join(app.dir, "reviewist", id, "NOTE.md"), "utf8");

test("a new Next.js error is offered once as a bug and saved with its error, file and line", async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  try {
    await asNext(page);
    await throwError(page, "Stand-in crash");
    const offer = overlay(page).locator(".offer");
    await offer.waitFor({ timeout: 5000 });
    assert.match((await offer.textContent()) ?? "", /Save this error as a bug\?.*Runtime Error: Stand-in crash.*server\.mjs \(5:1\)/);
    await offer.locator(".save").click();
    const sheet = overlay(page).locator(".sheet");
    assert.equal(await sheet.locator(".where").textContent(), "Next.js error");
    assert.match(await sheet.locator("textarea").inputValue(), /^Runtime Error: Stand-in crash/);
    assert.equal(await sheet.locator('.tags [aria-pressed="true"]').textContent(), "Bug");
    await sheet.locator(".save").click();
    const toast = await overlay(page).locator(".toast").textContent();
    const id = /Saved as (PA-\d{6})/.exec(toast ?? "")?.[1];
    assert.ok(id, `toast: ${toast}`);
    const raw = noteFile(id);
    assert.match(raw, /tags: \[Bug\]/);
    assert.match(raw, /## Error\n\n```text\nRuntime Error: Stand-in crash/);
    assert.match(raw, /## Code location\n\nFile: server\.mjs, line 5, where the error was thrown/);
    assert.doesNotMatch(raw, /### Marked HTML/, "Next.js's popup isn't the app's HTML");

    // The same error again, after a reload, isn't offered again.
    await asNext(page);
    await throwError(page, "Stand-in crash");
    await page.waitForTimeout(2500);
    assert.equal(await offer.count(), 0);
  } finally {
    await page.close();
  }
});

test("while marking, pressing Next.js's Issues pill marks the error; outside marking it is left alone", async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  try {
    await asNext(page);
    await page.evaluate(`localStorage.setItem("reviewist.askedErrors.PA", JSON.stringify(["Pill crash"]))`);
    await throwError(page, "Pill crash");
    const pill = page.locator("nextjs-portal [data-issues]");
    const pressed: string[] = [];
    await page.exposeFunction("__pressed", (what: string) => pressed.push(what));
    await page.evaluate(`document.querySelector("nextjs-portal").shadowRoot.querySelector("[data-issues]").addEventListener("click", () => window.__pressed("pill"))`);
    await pill.click();
    assert.deepEqual(pressed, ["pill"], "Next.js gets the press outside marking");
    await overlay(page).locator("button.button").click();
    const b = await pill.boundingBox();
    assert.ok(b);
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    const sheet = overlay(page).locator(".sheet");
    assert.equal(await sheet.locator(".where").textContent(), "Next.js error");
    assert.match(await sheet.locator("textarea").inputValue(), /Pill crash/);
    assert.deepEqual(pressed, ["pill"], "marking doesn't press it");
  } finally {
    await page.close();
  }
});

test("a GitHub issue is made from a note in the notes panel, from an editable preview", async () => {
  const id = /PA-\d{6}/.exec(fs.readdirSync(path.join(app.dir, "reviewist")).join(" "))?.[0];
  assert.ok(id);
  const page = await browser.newPage({ viewport: { width: 1300, height: 1000 } });
  try {
    await page.goto(url);
    const o = overlay(page);
    await o.locator("button.button").click();
    await o.locator(".notes-pill").click();
    await o.locator(".row", { hasText: id }).click();
    await o.getByRole("button", { name: "Create GitHub issue" }).click();
    const form = o.locator(".issue-form");
    await waitFor(async () => assert.match((await form.locator(".tool-hint").first().textContent()) ?? "", /acme\/plain-app/));
    const body = await form.getByLabel("Issue text").inputValue();
    assert.match(body, /## Error/);
    await form.getByLabel("Issue title").fill("Stand-in crash on the home page");
    await form.getByRole("button", { name: "Create issue" }).click();
    await o.getByRole("link", { name: "GitHub issue" }).waitFor({ timeout: 10_000 });
    const posted = JSON.parse(fs.readFileSync(ghLog, "utf8")) as { repo: string; title: string; body: string; label?: string };
    assert.deepEqual([posted.repo, posted.title], ["acme/plain-app", "Stand-in crash on the home page"]);
    // Dev issues carry the label the agent workflow starts on (v1.1 step 6).
    assert.equal(posted.label, "reviewist");
    assert.equal(posted.body, body);
    assert.match(noteFile(id), /\nissue: https:\/\/github\.com\/acme\/plain-app\/issues\/12\n/);
  } finally {
    await page.close();
  }
});
