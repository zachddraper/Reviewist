// Full flow from the plan's step 4: a note goes from New to Closed through the app's own
// pages (phone) and the full inbox on the PC, with the access limits in place.
// Runs the built CLI: npm run test:e2e.
import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { type Browser, type BrowserContext, chromium, devices, type Page } from "playwright";
import { freePort, type SampleApp, sampleApp, waitFor } from "./helpers.ts";

let app: SampleApp;
let dev: ChildProcess | undefined;
let browser: Browser;
let url: string;
let inboxUrl: string;
let inboxPort: number;

before(async () => {
  app = await sampleApp();
  app.reviewist("connect", "--abbreviation", "PA", "--yes");
  inboxPort = await freePort();
  app.reviewist("settings", "set", "inbox.port", String(inboxPort));
  dev = await app.start();
  url = `http://127.0.0.1:${app.port}/`;
  inboxUrl = `http://localhost:${inboxPort}/`;
  browser = await chromium.launch({ args: ["--proxy-server=direct://", "--proxy-bypass-list=*"] });
});

after(async () => {
  await browser?.close();
  dev?.kill("SIGTERM");
});

const overlay = (page: Page) => page.locator("reviewist-overlay");
const noteFolder = (id: string, archived = false) => path.join(app.dir, "reviewist", ...(archived ? ["archived"] : []), id);

function status(port: number, p: string, host: string): Promise<number> {
  return new Promise((resolve) => {
    http
      .get({ host: "127.0.0.1", port, path: p, headers: { host, "x-reviewist": "1" } }, (res) => (res.resume(), resolve(res.statusCode ?? 0)))
      .on("error", () => resolve(0));
  });
}

async function saveNote(page: Page, text: string): Promise<string> {
  const o = overlay(page);
  await o.locator("button.button").click();
  const t = await page.locator("#title").boundingBox();
  assert.ok(t);
  await page.mouse.click(t.x + 5, t.y + 5);
  await o.locator("textarea").fill(text);
  await o.locator(".save").click();
  const toast = await o.locator(".toast").textContent();
  const id = /Saved as (PA-\d{6})/.exec(toast ?? "")?.[1];
  assert.ok(id, `toast: ${toast}`);
  return id;
}

async function phoneNote(context: BrowserContext, id: string): Promise<Page> {
  const page = await context.newPage();
  await page.goto(url);
  const o = overlay(page);
  await o.locator("button.button").tap();
  await o.locator(".notes-pill").tap();
  await o.locator(".row", { hasText: id }).tap();
  await o.locator(".detail h3").waitFor();
  return page;
}

async function inboxRow(page: Page, id: string) {
  await page.goto(inboxUrl);
  await page.locator(".note-row", { hasText: id }).click();
  await page.locator(".detail h2").waitFor();
}

test("a note goes from New to Closed: replied to and sent back on the phone, checked and closed on the PC", async () => {
  const desktop = await browser.newPage({ viewport: { width: 1300, height: 850 } });
  const errors: string[] = [];
  desktop.on("pageerror", (e) => errors.push(e.message));
  await desktop.goto(url);
  const id = await saveNote(desktop, "The title should say Orders");

  // Phone: the notes list shows this app's open notes; reply, then Show me on the same page.
  const phone = await browser.newContext({ ...devices["iPhone 13"] });
  let page = await phoneNote(phone, id);
  let o = overlay(page);
  assert.equal(await o.locator(".detail .chip").first().textContent(), "New");
  assert.equal(await o.locator("button", { hasText: "Reopen" }).count(), 0, "a New note has nothing to reopen");
  await o.locator(".detail textarea").fill("Seen on the phone too.");
  await o.locator("button", { hasText: "Reply" }).tap();
  await waitFor(async () => assert.match((await o.locator(".reply .body").last().textContent()) ?? "", /Seen on the phone too/));
  await o.locator("button", { hasText: "Show me" }).tap();
  await o.locator(".show-card").waitFor();
  assert.match((await o.locator(".show-card .title").textContent()) ?? "", new RegExp(id));
  assert.ok(await o.locator(".show-card img").isVisible(), "the original screenshot is beside the mark");
  const ring = await o.locator(".show-mark").boundingBox();
  const title = await page.locator("#title").boundingBox();
  assert.ok(ring && title);
  assert.ok(Math.abs(ring.x + 4 - title.x) < 3 && Math.abs(ring.width - 8 - title.width) < 3, "the mark is on the marked item");
  await o.locator(".show-card button", { hasText: "Done" }).tap();
  assert.equal(await o.locator(".show-card").count(), 0);
  await page.close();

  // PC: the inbox lists it; the owner sets In progress, then Ready to check.
  const pc = await browser.newPage({ viewport: { width: 1300, height: 850 } });
  pc.on("pageerror", (e) => errors.push(e.message));
  await inboxRow(pc, id);
  assert.match((await pc.locator(".detail").textContent()) ?? "", /Seen on the phone too/);
  await pc.locator(".detail select").selectOption("In progress");
  await waitFor(async () => assert.match(fs.readFileSync(path.join(noteFolder(id), "NOTE.md"), "utf8"), /^status: In progress$/m));
  await waitFor(async () => assert.equal(await pc.locator(".detail select").inputValue(), "In progress"));
  await pc.locator(".detail select:enabled").selectOption("Ready to check");
  await waitFor(async () => assert.match(fs.readFileSync(path.join(noteFolder(id), "NOTE.md"), "utf8"), /^status: Ready to check$/m));

  // Phone: not fixed yet, so it goes back to New with a reply.
  page = await phoneNote(phone, id);
  o = overlay(page);
  assert.equal(await o.locator(".detail .chip").first().textContent(), "Ready to check");
  const reopen = o.locator("button", { hasText: "Reopen" });
  assert.equal(await reopen.isDisabled(), true, "reopening needs a reply first");
  await o.locator(".detail textarea").fill("Still says Home.");
  await reopen.tap();
  await waitFor(async () => assert.equal(await o.locator(".detail .chip").first().textContent(), "New"));
  await page.close();

  // PC: fixed and checked; the owner closes it, and it moves to the archive.
  await inboxRow(pc, id);
  await pc.locator(".detail select").selectOption("Ready to check");
  await waitFor(async () => assert.match(fs.readFileSync(path.join(noteFolder(id), "NOTE.md"), "utf8"), /^status: Ready to check$/m));
  await pc.locator(".detail button", { hasText: "Close note" }).click();
  await waitFor(async () => assert.ok(fs.existsSync(path.join(noteFolder(id, true), "NOTE.md"))));
  const raw = fs.readFileSync(path.join(noteFolder(id, true), "NOTE.md"), "utf8");
  assert.match(raw, /^status: Closed$/m);
  assert.match(raw, /### Owner · .*\n\nSeen on the phone too\./);
  assert.match(raw, /### Owner · .*\n\nStill says Home\./);
  await waitFor(async () => assert.equal(await pc.locator(".note-row", { hasText: id }).count(), 0));
  await pc.locator(".tab", { hasText: "Archived" }).click();
  await waitFor(async () => assert.match((await pc.locator(".note-row", { hasText: id }).textContent()) ?? "", /Closed/));

  // Phone: the closed note is under Archived, and can be reopened from there.
  page = await phone.newPage();
  await page.goto(url);
  o = overlay(page);
  await o.locator("button.button").tap();
  await o.locator(".notes-pill").tap();
  await o.locator(".panel-body .tabs").waitFor();
  assert.equal(await o.locator(".row", { hasText: id }).count(), 0, "not in the open list");
  await o.locator(".tab", { hasText: "Archived" }).tap();
  await o.locator(".row", { hasText: id }).tap();
  assert.equal(await o.locator(".buttons button", { hasText: "Reply" }).count(), 0, "a closed note is only reopened");
  await o.locator(".detail textarea").fill("Came back after the update.");
  await o.locator(".buttons button", { hasText: "Reopen" }).tap();
  // Reopening moves the folder back, then writes the status: wait for both.
  await waitFor(async () => assert.match(fs.readFileSync(path.join(noteFolder(id), "NOTE.md"), "utf8"), /^status: New$/m));
  await phone.close();
  assert.deepEqual(errors, []);
});

test("Show me from the PC opens the app's page with the mark beside the screenshot", async () => {
  const desktop = await browser.newPage({ viewport: { width: 1300, height: 850 } });
  await desktop.goto(url);
  const id = await saveNote(desktop, "Show this one");
  await desktop.close();

  const context = await browser.newContext({ viewport: { width: 1300, height: 850 } });
  const pc = await context.newPage();
  await inboxRow(pc, id);
  const [shown] = await Promise.all([context.waitForEvent("page"), pc.locator(".detail button", { hasText: "Show me" }).click()]);
  await shown.waitForURL(`http://localhost:${app.port}/`);
  const o = overlay(shown);
  await o.locator(".show-card").waitFor();
  assert.match((await o.locator(".show-card .title").textContent()) ?? "", new RegExp(id));
  assert.ok(await o.locator(".show-mark").isVisible());
  await context.close();
});

test("access limits: the app's address can't reach the full inbox or other notes", async () => {
  // The inbox listens on this PC's loopback address only.
  const other = Object.values(os.networkInterfaces())
    .flat()
    .find((i) => i && i.family === "IPv4" && !i.internal)?.address;
  if (other) {
    const reached = await new Promise<boolean>((resolve) => {
      http.get({ host: other, port: inboxPort, path: "/", timeout: 2000 }, (res) => (res.resume(), resolve(true))).on("error", () => resolve(false));
    });
    assert.equal(reached, false, `the inbox answered on ${other}`);
  }
  // On the app's address: no status changes, no other apps, nothing of the PC's.
  const host = `phone.example:${app.port}`;
  assert.equal(await status(app.port, "/__reviewist/api/inbox/notes", host), 200);
  assert.equal(await status(app.port, "/__reviewist/api/inbox/notes/ZZ-1", host), 404);
  assert.equal(await status(inboxPort, "/api/inbox", `phone.example:${inboxPort}`), 421);
});
