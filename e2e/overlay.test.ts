// Full flow from the plan's step 3: mark and save a note on desktop and on a phone-sized
// touch screen, through the real gateway and overlay. Runs the built CLI: npm run test:e2e.
import assert from "node:assert/strict";
import type { ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { after, before, test } from "node:test";
import { type Browser, chromium, devices, type Page } from "playwright";
import { root, type SampleApp, sampleApp, waitFor } from "./helpers.ts";

let app: SampleApp;
let dev: ChildProcess | undefined;
let browser: Browser;
let url: string;

before(async () => {
  app = await sampleApp();
  app.reviewist("connect", "--abbreviation", "PA", "--yes");
  dev = await app.start();
  url = `http://127.0.0.1:${app.port}/`;
  // Keep any proxy set for this machine out of the way of a local address.
  browser = await chromium.launch({ args: ["--proxy-server=direct://", "--proxy-bypass-list=*"] });
});

after(async () => {
  await browser?.close();
  dev?.kill("SIGTERM");
});

const overlay = (page: Page) => page.locator("reviewist-overlay");
const noteFile = (id: string) => path.join(app.dir, "reviewist", id, "NOTE.md");
const readNote = (id: string) => fs.readFileSync(noteFile(id), "utf8");

async function save(page: Page, text: string, tag?: string): Promise<string> {
  const o = overlay(page);
  await o.locator("textarea").fill(text);
  if (tag) await o.locator(".tags button", { hasText: tag }).click();
  await o.locator(".save").click();
  const toast = await o.locator(".toast").textContent();
  const id = /Saved as (PA-\d{6})/.exec(toast ?? "")?.[1];
  assert.ok(id, `toast: ${toast}`);
  return id;
}

test("desktop: click an item, write a note, and it lands in the project with what was captured", async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(url);
  const o = overlay(page);
  await o.locator("button.button").click();

  // Mark mode pauses the app: its button isn't pressed.
  const go = await page.locator("#go").boundingBox();
  assert.ok(go);
  await page.mouse.click(go.x + 5, go.y + 5);
  assert.equal(await page.locator("#clicks").textContent(), "Clicks: 0");
  await o.locator(".cancel").click();

  await o.locator("button.button").click();
  const h1 = await page.locator("#title").boundingBox();
  assert.ok(h1);
  // With a mouse, the item under it is outlined before it's clicked.
  await page.mouse.move(h1.x + 5, h1.y + 5, { steps: 3 });
  const hover = o.locator("[data-reviewist-hover]");
  await hover.waitFor({ state: "visible" });
  await page.mouse.click(h1.x + 5, h1.y + 5);
  assert.equal(await hover.isVisible(), false, "the hover outline gives way to the mark");
  // Without components, the item itself is outlined.
  const mark = await o.locator(".mark").boundingBox();
  assert.ok(mark && Math.abs(mark.x - (h1.x - 3)) < 2 && Math.abs(mark.width - (h1.width + 6)) < 2, JSON.stringify({ mark, h1 }));
  const id = await save(page, "Title is too big\nIt wraps on small screens.", "Wording");

  const raw = readNote(id);
  assert.match(raw, /^description: Title is too big$/m);
  assert.match(raw, /^tags: \[Wording\]$/m);
  assert.match(raw, /^page: \/$/m);
  assert.match(raw, /^device: Linux|Windows|Mac/m);
  assert.match(raw, /^ {2}kind: item$/m);
  assert.match(raw, /^ {2}selector: "?#title"?$/m);
  assert.match(raw, /```html\n<h1 id="title">Plain app<\/h1>\n```/);
  assert.match(raw, /!\[Screenshot\]\(screenshot.jpg\)/);
  const jpeg = fs.readFileSync(path.join(app.dir, "reviewist", id, "screenshot.jpg"));
  assert.deepEqual([...jpeg.subarray(0, 3)], [0xff, 0xd8, 0xff]);
  assert.deepEqual(errors, []);
  await page.close();
});

test("desktop: drag a box; the saved HTML leaves out password fields", async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.goto(url);
  const o = overlay(page);
  await o.locator("button.button").click();
  const form = await page.locator("#sign-in").boundingBox();
  assert.ok(form);
  await page.mouse.move(form.x + 2, form.y + 2);
  await page.mouse.down();
  await page.mouse.move(form.x + 120, form.y + form.height - 2, { steps: 5 });
  await page.mouse.up();
  const id = await save(page, "Sign-in fields are cramped");
  const raw = readNote(id);
  assert.match(raw, /^ {2}kind: box$/m);
  assert.match(raw, /name="user"/);
  assert.doesNotMatch(raw, /password|secret/);
  await page.close();
});

test("desktop: right-click opens Reviewist's menu, Escape closes it, Shift+right-click doesn't", async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.goto(url);
  const o = overlay(page);
  await page.locator("#link").click({ button: "right" });
  assert.deepEqual(await o.locator(".menu button").allTextContents(), ["Feedback", "Copy", "Open link in new tab"]);
  await page.keyboard.press("Escape");
  assert.equal(await o.locator(".menu").count(), 0);
  await page.locator("#link").click({ button: "right", modifiers: ["Shift"] });
  assert.equal(await o.locator(".menu").count(), 0);
  await page.keyboard.press("Escape");

  await page.locator("h2").first().click({ button: "right" });
  await o.locator(".menu button", { hasText: "Feedback" }).click();
  assert.equal(await o.locator(".sheet").count(), 1);
  await page.keyboard.press("Escape");
  assert.equal(await page.evaluate<string>("window.__reviewist?.state()"), "idle");
  await page.close();
});

test("a note that can't be sent waits on the device and is sent later", async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.goto(url);
  const o = overlay(page);
  await page.route("**/__reviewist/api/notes", (r) => r.abort());
  await o.locator("button.button").click();
  const p = await page.locator("#clicks").boundingBox();
  assert.ok(p);
  await page.mouse.click(p.x + 5, p.y + 5);
  await o.locator("textarea").fill("Saved while the PC was away");
  await o.locator(".save").click();
  assert.match((await o.locator(".toast").textContent()) ?? "", /Kept on this device/);
  assert.equal(await o.locator(".count").textContent(), "1");

  // It survives a reload, then goes out once Reviewist answers again.
  await page.reload();
  assert.equal(await o.locator(".count").textContent(), "1");
  await page.unroute("**/__reviewist/api/notes");
  await page.evaluate("window.dispatchEvent(new Event('online'))");
  const toast = await waitFor(async () => {
    const t = (await o.locator(".toast").textContent()) ?? "";
    if (!t.startsWith("Sent")) throw new Error(t);
    return t;
  });
  const id = /PA-\d{6}/.exec(toast)?.[0] as string;
  assert.match(readNote(id), /Saved while the PC was away/);
  assert.equal(await o.locator(".count").count(), 0);
  await page.close();
});

test("the button puts itself back, and says when the dev server has stopped", async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.goto(url);
  await page.evaluate("document.querySelector('reviewist-overlay')?.remove()");
  await waitFor(async () => assert.equal(await overlay(page).locator("button.button").count(), 1), 3000);
  await page.route("**/__reviewist/status", (r) => r.fulfill({ json: { devServer: "down" } }));
  await page.evaluate("document.dispatchEvent(new Event('visibilitychange'))");
  assert.match((await overlay(page).locator(".banner").textContent()) ?? "", /dev server has stopped/);
  await page.close();
});

test("phone: tap, hold then drag, scroll in mark mode, and long-press", async () => {
  const context = await browser.newContext({ ...devices["iPhone 13"] });
  const page = await context.newPage();
  await page.goto(url);
  const cdp = await context.newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
    cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const hold = (ms: number) => page.waitForTimeout(ms);
  const o = overlay(page);
  const state = () => page.evaluate<string>("window.__reviewist?.state()");

  // Long-press outside mark mode opens the sheet on that item.
  const h2 = await page.locator("h2").first().boundingBox();
  assert.ok(h2);
  await touch("touchStart", h2.x + 10, h2.y + 5);
  await hold(600);
  await touch("touchEnd");
  assert.equal(await state(), "composing");
  await o.locator(".cancel").tap();

  // A plain drag in mark mode scrolls the page.
  await o.locator("button.button").tap();
  const before = await page.evaluate<number>("scrollY");
  await touch("touchStart", 200, 500);
  for (let i = 1; i <= 8; i++) await touch("touchMove", 200, 500 - i * 30);
  await touch("touchEnd");
  await waitFor(async () => assert.ok((await page.evaluate<number>("scrollY")) > before));
  assert.equal(await state(), "marking");

  // Hold, then drag, boxes an area.
  const cards = page.locator("section.card");
  const a = await cards.nth(2).boundingBox();
  const b = await cards.nth(3).boundingBox();
  assert.ok(a && b);
  await touch("touchStart", a.x + 10, a.y + 10);
  await hold(600);
  for (let i = 1; i <= 5; i++) await touch("touchMove", a.x + 10 + i * 30, a.y + 10 + (i * (b.y + 20 - a.y)) / 5);
  await touch("touchEnd");
  assert.equal(await state(), "composing");
  const id = await save(page, "These two cards are too close", "Idea");
  const raw = readNote(id);
  assert.match(raw, /^ {2}kind: box$/m);
  assert.match(raw, /^device: .*390x\d+ at 3x$/m);
  assert.match(raw, /^ {2}viewport: 390x\d+$/m);

  // A box low on the screen, where the sheet opens, stays where it was drawn: the page doesn't
  // move when the sheet opens, nor while the note is written (the owner, 2026-12-14).
  await o.locator("button.button").tap();
  await page.evaluate("scrollTo(0, 300)");
  await hold(300);
  const still0 = await page.evaluate<number>("scrollY");
  await touch("touchStart", 60, 500);
  await hold(600);
  for (let i = 1; i <= 5; i++) await touch("touchMove", 60 + i * 40, 500 + i * 24);
  const drawn = await o.locator(".mark").boundingBox();
  await touch("touchEnd");
  assert.equal(await state(), "composing");
  await hold(500);
  assert.equal(await page.evaluate<number>("scrollY"), still0, "the page didn't move when the sheet opened");
  assert.equal((await o.locator(".mark").boundingBox())?.y, drawn?.y, "the box stayed where it was drawn");
  await touch("touchStart", 200, 200);
  for (let i = 1; i <= 8; i++) await touch("touchMove", 200, 200 + i * 30);
  await touch("touchEnd");
  await hold(300);
  assert.equal(await page.evaluate<number>("scrollY"), still0, "the page didn't scroll while writing the note");
  await o.locator(".cancel").tap();

  // A tap picks one item.
  await o.locator("button.button").tap();
  const p = await page.locator("#title").boundingBox();
  assert.ok(p);
  await page.locator("#title").scrollIntoViewIfNeeded();
  const q = await page.locator("#title").boundingBox();
  assert.ok(q);
  await touch("touchStart", q.x + 5, q.y + 5);
  await touch("touchEnd");
  assert.equal(await o.locator(".where").textContent(), "<h1>");
  await o.locator(".cancel").tap();

  // A swipe on the notes panel never scrolls the app behind it.
  await o.locator("button.button").tap();
  await o.locator(".notes-pill").tap();
  await o.locator(".panel .row").first().waitFor();
  await page.waitForTimeout(400); // the panel grows out of the button
  const head = await o.locator(".panel-head").boundingBox();
  assert.ok(head);
  const still = await page.evaluate<number>("scrollY");
  for (const dir of [1, -1]) {
    await touch("touchStart", head.x + 100, head.y + 20);
    for (let i = 1; i <= 8; i++) await touch("touchMove", head.x + 100, head.y + 20 - dir * i * 30);
    await touch("touchEnd");
    assert.equal(await page.evaluate<number>("scrollY"), still, "the page didn't move");
  }
  await context.close();
});

test("a rebuilt overlay shows after a refresh while the dev server keeps running", async () => {
  const file = path.join(root, "dist", "modules", "overlay", "overlay.client.js");
  const original = fs.readFileSync(file);
  const page = await browser.newPage();
  try {
    await page.goto(url);
    assert.equal(await page.evaluate<number | undefined>("window.__rvRebuilt"), undefined);
    // Swap the file in whole, as the build does.
    fs.writeFileSync(`${file}.tmp`, Buffer.concat([original, Buffer.from("\nwindow.__rvRebuilt = 1;\n")]));
    fs.renameSync(`${file}.tmp`, file);
    await page.reload();
    assert.equal(await page.evaluate<number | undefined>("window.__rvRebuilt"), 1);
    await overlay(page).locator("button.button").waitFor();
    assert.equal(dev?.exitCode, null, "Reviewist and the dev server are still running");
  } finally {
    fs.writeFileSync(file, original);
    await page.close();
  }
});

test("dev auto-update: Reviewist reloads itself once no note is being written, keeps marking, and says so", async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  // Turn on auto-update for this page only, without touching the real Reviewist folder.
  let loads = 0;
  await page.route("**/__reviewist/overlay.js*", async (r) => {
    loads++;
    const res = await r.fetch();
    let js = (await res.text()).replace('"devUpdate":false', '"devUpdate":true');
    if (loads > 1) js = js.replace(/"bundle":"\w+"/, '"bundle":"newer"') + "\nwindow.__rvReloads = (window.__rvReloads ?? 0) + 1;";
    await r.fulfill({ response: res, body: js });
  });
  let update: Record<string, unknown> = { state: "idle", restart: false };
  await page.route("**/__reviewist/status", (r) => r.fulfill({ json: { devServer: "up", update } }));
  const poke = () => page.evaluate("document.dispatchEvent(new Event('visibilitychange'))");
  const noticeText = async (expected: RegExp) =>
    waitFor(async () => assert.match((await overlay(page).locator(".notice").first().textContent({ timeout: 1000 })) ?? "", expected), 5000);
  // Gives the status answer time to arrive before checking nothing shows.
  const noNotice = async () => {
    await page.waitForTimeout(500);
    assert.equal(await overlay(page).locator(".notice").count(), 0);
  };
  try {
    await page.goto(url);
    await page.evaluate("window.__rvSamePage = true");
    const o = overlay(page);
    const reloads = () => page.evaluate("window.__rvReloads ?? 0");
    const pillText = () => o.locator(".notes-pill:not([hidden])").textContent({ timeout: 1000 }).catch(() => "");

    // A note is being written when the update arrives: Reviewist waits.
    await o.locator("button.button").click();
    const h1 = await page.locator("#title").boundingBox();
    assert.ok(h1);
    await page.mouse.click(h1.x + 5, h1.y + 5);
    await o.locator("textarea").fill("Not saved yet");
    update = { state: "idle", restart: false, bundle: "newer" };
    await poke();
    await page.waitForTimeout(800);
    assert.equal(await reloads(), 0, "no reload while a note is being written");
    assert.equal(await o.locator("textarea").inputValue(), "Not saved yet");
    await save(page, "Not saved yet", "Idea");

    // Marking, with nothing being written: it swaps itself in, still marking, and says so.
    await page.waitForTimeout(400);
    await o.locator("button.button").click();
    await poke();
    await waitFor(async () => assert.equal(await reloads(), 1), 5000);
    assert.equal(await page.evaluate("window.__rvSamePage"), true, "the app's page wasn't reloaded");
    assert.equal(await page.locator("reviewist-overlay").count(), 1);
    assert.equal(await page.evaluate("window.__reviewist?.state()"), "marking");
    assert.equal(await o.locator(".notice").count(), 0);
    await page.keyboard.press("Escape");
    await waitFor(async () => assert.equal(await page.evaluate("window.__reviewist?.state()"), "idle"), 3000);
    await waitFor(async () => assert.match((await pillText()) ?? "", /Reviewist updated/), 3000);
    await waitFor(async () => assert.equal(await o.locator(".notes-pill:not([hidden])").count(), 0), 5000);
    await poke();
    await page.waitForTimeout(500);
    assert.equal(await reloads(), 1, "the new overlay is the one served");

    // Server-side changes need a restart: the pill says so until pressed.
    update = { state: "idle", restart: true, bundle: "other" };
    await poke();
    await waitFor(async () => assert.match((await pillText()) ?? "", /Restart reviewist dev/), 3000);
    await o.locator(".notes-pill").click();
    await poke();
    await page.waitForTimeout(500);
    assert.equal(await o.locator(".notes-pill:not([hidden])").count(), 0);
    // A stopped update says why and can be closed.
    update = { state: "stopped", message: "The Reviewist folder has uncommitted changes.", restart: false, bundle: "newer" };
    await poke();
    await noticeText(/couldn't update: The Reviewist folder has uncommitted/);
    await o.locator(".notice .close").click();
    await poke();
    await noNotice();
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});

test("the button stays by the screen's edge when the Next.js badge widens into an issues pill", async () => {
  // The plain app pretends to be Next.js, with a stand-in for its badge at the top right.
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  await page.route("**/__reviewist/overlay.js*", async (r) => {
    const res = await r.fetch();
    await r.fulfill({ response: res, body: (await res.text()).replace(/"profile":"\w+"/, '"profile":"nextjs"') });
  });
  try {
    await page.goto(url);
    await page.evaluate(`{
      const portal = document.createElement("nextjs-portal");
      const shadow = portal.attachShadow({ mode: "open" });
      shadow.innerHTML = '<div data-next-badge style="position:fixed;top:20px;right:20px;height:36px;display:flex;align-items:center;gap:2px;background:#222;border-radius:18px">' +
        '<button id="next-logo" data-next-mark style="width:32px;height:32px;margin:2px;border-radius:50%"></button>' +
        '<div data-issues style="display:none;width:87px;height:32px"></div></div>';
      document.body.append(portal);
    }`);
    // The badge's end by the screen's edge: 20 px from the right, 36 px tall. Notes saved by the
    // tests above show as a count on the button; the Notes pill stays in until marking.
    const byEdge = async () =>
      waitFor(async () => {
        const b = await overlay(page).locator("button.button").boundingBox();
        assert.ok(b);
        assert.ok(Math.abs(b.x + b.width - (1200 - 20)) < 1, `button's right end ${b.x + b.width}`);
        assert.equal(b.height, 36);
        assert.ok(Math.abs(b.y - (20 + 36 + 9)) < 1, `button top ${b.y}, 9 px below the badge`);
        assert.equal(await overlay(page).locator(".notes-pill:not([hidden])").count(), 0, "no pill at rest");
      }, 3000);
    await byEdge();
    // The pill grows to the left, away from the screen's edge; the button stays where it was.
    await page.evaluate(`document.querySelector("nextjs-portal").shadowRoot.querySelector("[data-issues]").style.display = "block"`);
    await byEdge();

    // With the badge at the bottom, the button is held from the bottom too, so it moves with the
    // badge as soon as the screen's height changes, as on an iPhone while Safari's bars shrink.
    await page.evaluate(`Object.assign(document.querySelector("nextjs-portal").shadowRoot.querySelector("[data-next-badge]").style, { top: "auto", bottom: "20px" })`);
    await waitFor(async () => {
      const b = await overlay(page).locator("button.button").boundingBox();
      assert.ok(b && Math.abs(b.y + b.height - (800 - 20 - 36 - 9)) < 1, `button bottom ${b && b.y + b.height}`);
    }, 3000);
    assert.notEqual(await overlay(page).locator("button.button").evaluate((e) => e.style.bottom), "");
    await page.setViewportSize({ width: 1200, height: 700 });
    const b = await overlay(page).locator("button.button").boundingBox();
    assert.ok(b && Math.abs(b.y + b.height - (700 - 20 - 36 - 9)) < 1, "moved with the badge at once");
  } finally {
    await page.close();
  }
});

test("note shortcuts: /tag sets a tag, Enter saves, Notes toggles the list, Space takes a note", async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.goto(url);
    // Like many apps, this one takes "/" for its own search unless a text field has the focus.
    await page.addScriptTag({
      content: `const search = document.createElement("input");
search.id = "app-search";
document.body.append(search);
document.addEventListener("keydown", (e) => {
  if (e.key === "/" && !/^(INPUT|TEXTAREA)$/.test(e.target.tagName)) {
    e.preventDefault();
    search.focus();
  }
});`,
    });
    const o = overlay(page);
    await o.locator("button.button").click();
    const go = await page.locator("#go").boundingBox();
    assert.ok(go);
    await page.mouse.click(go.x + 5, go.y + 5);
    const text = o.locator("textarea");
    await text.pressSequentially("Wrong label /bu");
    assert.equal(await page.evaluate("document.activeElement?.id ?? ''"), "", "the app's / shortcut didn't take the key");
    await o.locator(".suggest button", { hasText: "Bug" }).waitFor();
    await text.press("Enter");
    assert.equal(await o.locator(".tags button", { hasText: "Bug" }).getAttribute("aria-pressed"), "true");
    assert.equal(await text.inputValue(), "Wrong label ");
    await text.press("Shift+Enter");
    await text.pressSequentially("second line /idea");
    await text.press("Escape");
    await text.press("Enter");
    const toast = await o.locator(".toast").textContent();
    const id = /Saved as (PA-\d{6})/.exec(toast ?? "")?.[1];
    assert.ok(id, `toast: ${toast}`);
    const file = readNote(id);
    assert.match(file, /^tags: \[Bug, Idea\]$/m);
    assert.match(file, /Wrong label\s*\nsecond line\s*$/m);
    assert.doesNotMatch(file, /\/idea/);

    // The Notes pill opens the list, and closes it when pressed again.
    await page.waitForTimeout(400);
    await o.locator("button.button").click();
    await o.locator(".notes-pill").click();
    await o.locator(".panel .tabs").waitFor();
    await o.locator(".notes-pill").click();
    await waitFor(async () => assert.equal(await o.locator(".panel:not([data-closing])").count(), 0), 3000);

    // Space with the list open takes a new note (at this width the panel shows the list alone).
    await page.waitForTimeout(400);
    await o.locator("button.button").dblclick();
    await o.locator(".panel .tabs").waitFor();
    await page.keyboard.press(" ");
    await waitFor(async () => assert.equal(await page.evaluate("window.__reviewist?.state()"), "marking"), 3000);
    assert.equal(await o.locator(".panel:not([data-closing])").count(), 0);
    await page.keyboard.press("Escape");

    // Space with a note open adds a new mark to that note.
    await page.waitForTimeout(400);
    await o.locator("button.button").dblclick();
    await o.locator(".row", { hasText: id }).click();
    await o.locator(".detail .keys", { hasText: "Space adds" }).waitFor();
    await page.keyboard.press(" ");
    await waitFor(async () => assert.equal(await page.evaluate("window.__reviewist?.state()"), "marking"), 3000);
    assert.match((await o.locator(".hint").textContent()) ?? "", new RegExp(`Adding to ${id}`));
    await page.mouse.click(go.x + 5, go.y + 5);
    assert.equal(await o.locator(".sheet-head strong").textContent(), `Add to ${id}`);
    await text.pressSequentially("Also here /wording");
    await text.press("Escape");
    await text.press("Enter");
    await waitFor(async () => assert.match((await o.locator(".toast").textContent()) ?? "", new RegExp(`Added to ${id}`)), 5000);
    await o.locator(".reply .added", { hasText: "Added mark" }).waitFor();
    assert.equal(await o.locator(".reply .added img").count(), 1);
    const after = readNote(id);
    assert.match(after, /^tags: \[Bug, Idea, Wording\]$/m);
    assert.match(after, /#### Added mark\n\n```yaml\npage: \//);
    assert.match(after, /!\[Screenshot\]\(screenshot-2\.jpg\)/);

    // The badge pressed with a note open does the same as Space: a new mark for that note.
    await page.waitForTimeout(400);
    await o.locator("button.button").click();
    await waitFor(async () => assert.equal(await page.evaluate("window.__reviewist?.state()"), "marking"), 3000);
    assert.match((await o.locator(".hint").textContent()) ?? "", new RegExp(`Adding to ${id}`));
    await page.keyboard.press("Escape");
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});

test("the badge: R at rest, a pill counting this session's notes, a check while marking, a dot when a note changes", async () => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  try {
    await page.goto(url);
    const o = overlay(page);
    const button = o.locator("button.button");
    const shown = async () => Number((await o.locator("button.button .tally").textContent({ timeout: 100 }).catch(() => "")) || 0);
    await o.locator('button.button .glyph[data-glyph="R"]').waitFor();
    const before = await shown();

    // Marking: amber with a check, where it was, and the grey Notes pill comes out from under it,
    // away from the screen's edge. Pressing the check stops it.
    const rest = await button.boundingBox();
    await button.click();
    await waitFor(async () => assert.ok(await button.evaluate((b) => b.classList.contains("active"))), 3000);
    assert.equal(await o.locator('button.button .glyph[data-glyph="check"]').count(), 1);
    await page.waitForTimeout(300);
    const [on, pill] = [await button.boundingBox(), await o.locator(".notes-pill").boundingBox()];
    assert.ok(rest && on && pill);
    assert.deepEqual([on.x, on.y, on.width], [rest.x, rest.y, 36], "the badge stays put");
    assert.ok(Math.abs(pill.x + pill.width - (on.x + on.width)) < 1 && pill.x < on.x - 30, `pill ${pill.x}..${pill.x + pill.width}`);
    assert.equal(pill.y, on.y);
    assert.match((await o.locator(".notes-pill").textContent()) ?? "", /^Notes\d+$/, "Notes and the session's count");
    assert.equal(Math.round(pill.width), 118, "the size of Next.js's 1 Issue badge, whatever the count");
    assert.equal(await o.locator("button.button .tally").count(), 0, "the count moves into the pill");
    await page.waitForTimeout(400); // two quick presses would open the notes list
    await button.click();
    await waitFor(async () => assert.equal(await page.evaluate("window.__reviewist?.state()"), "idle"), 3000);
    assert.equal(await o.locator("button.button .glyph").getAttribute("data-glyph"), "R");

    // A double-click opens the notes list from the badge and leaves marking off.
    await page.waitForTimeout(400);
    await button.dblclick();
    await o.locator(".panel .tabs").waitFor();
    assert.equal(await page.evaluate("window.__reviewist?.state()"), "idle");
    const [b, list] = [await button.boundingBox(), await o.locator(".panel").boundingBox()];
    assert.ok(b && list);
    await waitFor(async () => {
      const l = await o.locator(".panel").boundingBox();
      // The button is in the bottom corner here, so the list opens upward from it.
      assert.ok(l && Math.abs(l.y + l.height - (b.y - 9)) < 1.5, `list bottom ${l && l.y + l.height}, 9 px above the badge`);
    }, 3000);
    await page.keyboard.press("Escape");
    await waitFor(async () => assert.equal(await o.locator(".panel:not([data-closing])").count(), 0), 3000);

    // A new note adds to the count on the badge.
    await button.click();
    const go = await page.locator("#go").boundingBox();
    assert.ok(go);
    await page.mouse.click(go.x + 5, go.y + 5);
    const id = await save(page, "Counted on the badge");
    await waitFor(async () => assert.equal(await shown(), before + 1), 3000);
    assert.equal(await o.locator(".dot").count(), 0, "a new note isn't a change");

    // An agent marks it Ready to check: the count turns blue, until the notes list is opened.
    fs.writeFileSync(noteFile(id), readNote(id).replace(/^status: New$/m, "status: Ready to check"));
    await waitFor(async () => assert.equal(await o.locator(".tally.changed").count(), 1), 10_000);
    await button.click();
    await o.locator(".notes-pill").click();
    // With the list open the count is in the pill: it turns back once the list counts as seen.
    await waitFor(async () => assert.equal(await o.locator(".notes-pill .n").count(), 1), 3000);
    await waitFor(async () => assert.equal(await o.locator(".notes-pill .n.changed, .tally.changed").count(), 0), 3000);
    await page.keyboard.press("Escape");
    await page.reload();
    await o.locator("button.button .glyph").waitFor();
    await page.waitForTimeout(500);
    assert.equal(await o.locator(".tally.changed, .dot").count(), 0, "seen stays seen");
    assert.deepEqual(errors, []);
  } finally {
    await page.close();
  }
});
