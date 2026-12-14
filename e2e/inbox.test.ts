// Full flow from the plan's step 4: a note goes from New to Closed through the notes panel in the
// app's own pages, on a phone and on the PC, with the access limits in place. Since decision 0018
// the panel is the only inbox: search, status chips and choosing several are tested here too.
// Runs the built CLI: npm run test:e2e.
import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { after, before, test } from "node:test";
import { type Browser, type BrowserContext, chromium, devices, type Page } from "playwright";
import { type SampleApp, sampleApp, waitFor } from "./helpers.ts";

let app: SampleApp;
let dev: ChildProcess | undefined;
let browser: Browser;
let url: string;

before(async () => {
  app = await sampleApp();
  app.reviewist("connect", "--abbreviation", "PA", "--yes");
  dev = await app.start();
  url = `http://127.0.0.1:${app.port}/`;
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

/** The notes panel on the PC, with the note open. */
async function pcNote(page: Page, id: string): Promise<void> {
  await page.goto(url);
  const o = overlay(page);
  await o.locator("button.button").click();
  await o.locator(".notes-pill").click();
  await o.locator(".row", { hasText: id }).click();
  await o.locator(".detail h3").waitFor();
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

  // PC: the panel lists it; the owner sets In progress, then Ready to check.
  const pc = await browser.newPage({ viewport: { width: 1300, height: 850 } });
  pc.on("pageerror", (e) => errors.push(e.message));
  await pcNote(pc, id);
  const po = overlay(pc);
  assert.match((await po.locator(".detail").textContent()) ?? "", /Seen on the phone too/);
  await po.locator(".detail select.status-menu").selectOption("In progress");
  await waitFor(async () => assert.match(fs.readFileSync(path.join(noteFolder(id), "NOTE.md"), "utf8"), /^status: In progress$/m));
  await waitFor(async () => assert.equal(await po.locator(".detail select.status-menu").inputValue(), "In progress"));
  await po.locator(".detail select.status-menu:enabled").selectOption("Ready to check");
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
  await pcNote(pc, id);
  await po.locator(".detail select.status-menu").selectOption("Ready to check");
  await waitFor(async () => assert.match(fs.readFileSync(path.join(noteFolder(id), "NOTE.md"), "utf8"), /^status: Ready to check$/m));
  await po.locator(".detail button:enabled", { hasText: "Close note" }).click();
  await waitFor(async () => assert.ok(fs.existsSync(path.join(noteFolder(id, true), "NOTE.md"))));
  const raw = fs.readFileSync(path.join(noteFolder(id, true), "NOTE.md"), "utf8");
  assert.match(raw, /^status: Closed$/m);
  assert.match(raw, /### Owner · .*\n\nSeen on the phone too\./);
  assert.match(raw, /### Owner · .*\n\nStill says Home\./);
  await waitFor(async () => assert.equal(await po.locator(".row", { hasText: id }).count(), 0));
  await po.locator(".tab", { hasText: "Archived" }).click();
  await waitFor(async () => assert.match((await po.locator(".row", { hasText: id }).textContent()) ?? "", /Closed/));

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

test("the panel searches, filters by status and selects several notes (decisions 0018, 0021)", async () => {
  const add = (title: string) => /Saved (PA-\d{6})/.exec(app.reviewist("note", "add", "--title", title))?.[1] as string;
  const a = add("Search for the apple note");
  const b = add("Banana spacing is off");
  app.reviewist("note", "status", b, "In progress");
  const pc = await browser.newPage({ viewport: { width: 1300, height: 850 } });
  await pc.goto(url);
  const o = overlay(pc);
  await o.locator("button.button").click();
  await o.locator(".notes-pill").click();
  await o.locator(".row", { hasText: a }).waitFor();

  await o.locator("input.search").fill("apple");
  await waitFor(async () => assert.equal(await o.locator(".row").count(), 1));
  assert.match((await o.locator(".row").textContent()) ?? "", new RegExp(a));
  await o.locator("input.search").fill("");

  await o.locator(".filter-chip", { hasText: "In progress" }).click();
  await waitFor(async () => assert.equal(await o.locator(".row").count(), 1));
  assert.match((await o.locator(".row").textContent()) ?? "", new RegExp(b));
  await o.locator(".filter-chip", { hasText: "All" }).click();

  // Select mode (decision 0021): a link turns it on; click, Ctrl+click, Shift+click, Ctrl+A, box drag, Esc.
  const count = async () => (await o.locator(".choose .chosen-count").textContent()) ?? "";
  const selected = () => o.locator(".row.selected");
  await o.locator(".row", { hasText: a }).click();
  await o.locator(".detail").first().waitFor(); // outside select mode a click opens the note
  await o.locator("button.back").click();
  await o.locator(".select-links button", { hasText: /^Select$/ }).click();
  assert.equal(await o.locator(".select-links button", { hasText: "Cancel" }).count(), 1);
  const rows = o.locator(".row");
  const total = await rows.count();
  assert.ok(total >= 2);
  await rows.nth(0).click();
  assert.equal(await count(), "1 selected");
  await rows.nth(1).click({ modifiers: ["Control"] });
  assert.equal(await count(), "2 selected");
  await rows.nth(0).click({ modifiers: ["Control"] });
  assert.equal(await count(), "1 selected");
  await rows.nth(0).click();
  await rows.nth(total - 1).click({ modifiers: ["Shift"] });
  assert.equal(await count(), `${total} selected`);
  // No agent is set up: the panel says how, on the PC, and Copy prompt still works.
  assert.match((await o.locator(".choose").textContent()) ?? "", /reviewist agents add/);
  // Select all and Deselect all are one link in one spot: Deselect all once every note is selected.
  const toggle = o.locator(".select-links button").first();
  assert.equal(await toggle.textContent(), "Deselect all");
  assert.equal(await o.locator(".select-links button", { hasText: /^Select all$/ }).count(), 0);
  const spot = await toggle.boundingBox();
  await toggle.click();
  assert.equal(await count(), "0 selected");
  assert.equal(await toggle.textContent(), "Select all");
  assert.equal(await o.locator(".select-links button", { hasText: "Deselect all" }).count(), 0);
  const spot2 = await toggle.boundingBox();
  assert.ok(spot && spot2 && Math.abs(spot.x + spot.width - (spot2.x + spot2.width)) < 1, "same spot");
  await pc.keyboard.press("Control+a");
  assert.equal(await selected().count(), total);
  await toggle.click();
  await toggle.click();
  assert.equal(await count(), `${total} selected`);
  // A box drag over the first two rows selects just those.
  const r0 = await rows.nth(0).boundingBox();
  const r1 = await rows.nth(1).boundingBox();
  assert.ok(r0 && r1);
  await pc.mouse.move(r0.x + r0.width - 20, r0.y + 5);
  await pc.mouse.down();
  await pc.mouse.move(r1.x + r1.width - 40, r1.y + r1.height - 5, { steps: 6 });
  assert.equal(await o.locator(".select-box").count(), 1);
  await pc.mouse.up();
  assert.equal(await count(), "2 selected");
  assert.equal(await o.locator(".select-box").count(), 0);
  // Esc leaves select mode and keeps the panel open.
  await pc.keyboard.press("Escape");
  assert.equal(await selected().count(), 0);
  assert.equal(await o.locator(".select-links button", { hasText: /^Select$/ }).count(), 1);
  assert.equal(await o.locator(".panel").count(), 1);
  assert.match(await count(), /notes?$/);

  // A click on the app closes the list, unless a reply is typed and not sent.
  const box = await o.locator(".panel").boundingBox();
  assert.ok(box);
  const outside = { x: box.x > 100 ? 40 : box.x + box.width + 40, y: 300 };
  await pc.mouse.click(outside.x, outside.y);
  await o.locator(".panel").waitFor({ state: "detached" });
  await o.locator("button.button").click();
  await o.locator(".notes-pill").click();
  await o.locator(".row", { hasText: a }).click();
  await o.locator(".detail textarea").first().fill("Half a reply");
  await pc.mouse.click(outside.x, outside.y);
  await pc.waitForTimeout(400);
  assert.equal(await o.locator(".panel").count(), 1, "kept open with a reply typed");
  await pc.close();
});

test("access limits: the app's address reaches this app's notes only, and never sets anything up", async () => {
  const host = `phone.example:${app.port}`;
  assert.equal(await status(app.port, "/__reviewist/api/inbox/notes", host), 200);
  assert.equal(await status(app.port, "/__reviewist/api/inbox/notes/ZZ-1", host), 404);
  assert.equal(await status(app.port, "/__reviewist/api/inbox/agents/check", host), 404);
  assert.equal(await status(app.port, "/__reviewist/api/inbox/updates", host), 200, "what's on offer can be read");
  // The full inbox is gone: `reviewist inbox` isn't a command any more.
  assert.throws(() => app.reviewist("inbox"));
});
