// Full flow from the v1.1 plan's step 2: a sample page uses the built feedback package
// (`reviewist/feedback` in the browser, `reviewist/feedback/server` on its server) to send a
// report through the feedback route into a test store, and the screenshot has no typed text or
// password. Runs the built package: npm run test:e2e.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";
import { type Browser, chromium, type Page } from "playwright";
import { type FeedbackStore, readReport } from "../src/modules/feedback/index.ts";
import { freePort, root } from "./helpers.ts";

const browserPart = path.join(root, "dist", "feedback", "index.js");
const serverPart = path.join(root, "dist", "feedback", "server.js");
/** The sample app's own store: reports kept in memory, as JSON, like a database would. */
const saved = new Map<string, unknown>();
const copy = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown;
const store: FeedbackStore = {
  async create(report) {
    const id = String(saved.size + 1);
    saved.set(id, copy({ ...report, id }));
    return id;
  },
  async list(query) {
    return [...saved.values()].filter((r) => query.userId === undefined || (r as { user: { id: string } }).user.id === query.userId).map(copy);
  },
  async get(id) {
    return saved.has(id) ? copy(saved.get(id)) : undefined;
  },
  async reply(id, reply) {
    (saved.get(id) as { replies: unknown[] }).replies.push(copy(reply));
  },
  async setStatus(id, status) {
    (saved.get(id) as { status: string }).status = status;
  },
};
type ServerPart = {
  feedbackHandler(options: { store: FeedbackStore; identify: (request: Request) => { id: string; name?: string } | null }): (request: Request) => Promise<Response>;
};
let server: http.Server;
let browser: Browser;
let url: string;

const page = `<!doctype html><html><head><title>Sample</title><meta name="viewport" content="width=device-width, initial-scale=1">
<style>body{margin:0;padding:16px;background:#fff;font:16px sans-serif}
input,textarea{display:block;margin:12px 0;width:340px;height:64px;font:bold 44px monospace;color:#000;background:#fff;border:1px solid #ddd}
#target{margin-top:12px;padding:12px 20px}</style></head><body>
<input id="name" autocomplete="off"><input id="pw" type="password" autocomplete="off"><textarea id="about"></textarea>
<button id="target" type="button">Pay now</button>
<script type="module">
import { createFeedback } from "/feedback.js";
window.fb = createFeedback({ appVersion: "1.2.3" });
window.fbShowText = createFeedback({ hideText: false });
window.ready = true;
</script></body></html>`;

before(async () => {
  if (!fs.existsSync(browserPart) || !fs.existsSync(serverPart)) throw new Error("Build first: npm run build");
  const { feedbackHandler } = (await import(pathToFileURL(serverPart).href)) as ServerPart;
  const handler = feedbackHandler({
    store,
    identify: (req) => (/\buser=ann\b/.test(req.headers.get("cookie") ?? "") ? { id: "ann", name: "Ann" } : null),
  });
  const port = await freePort();
  server = http.createServer((req, res) => {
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
    res.end(page);
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${port}/`;
  browser = await chromium.launch({ args: ["--proxy-server=direct://", "--proxy-bypass-list=*"] });
});

after(async () => {
  await browser?.close();
  server?.closeAllConnections();
  server?.close();
});

async function open(): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 420, height: 700 }, deviceScaleFactor: 1 });
  await context.addCookies([{ name: "user", value: "ann", url }]);
  const p = await context.newPage();
  await p.goto(url);
  await p.waitForFunction("window.ready === true");
  return p;
}

/** Dark pixels inside each field on a screenshot, a little inside its border. */
async function darkPixels(p: Page, shot: string): Promise<Record<string, number>> {
  return (await p.evaluate(`(async () => {
    const img = new Image();
    img.src = ${JSON.stringify(shot)};
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(img, 0, 0);
    const scale = img.width / window.innerWidth;
    const out = {};
    for (const id of ["name", "pw", "about"]) {
      const r = document.getElementById(id).getBoundingClientRect();
      const inset = 6;
      const data = ctx.getImageData((r.left + inset) * scale, (r.top + inset) * scale, (r.width - 2 * inset) * scale, (r.height - 2 * inset) * scale).data;
      let dark = 0;
      for (let i = 0; i < data.length; i += 4) if (0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2] < 90) dark++;
      out[id] = dark;
    }
    return out;
  })()`)) as Record<string, number>;
}

test("the sample page sends a report through the route into the store, with no typed text or password in the screenshot", async () => {
  const p = await open();
  await p.fill("#name", "WWWWWWW");
  await p.fill("#pw", "hunter22");
  await p.fill("#about", "MMMMMMM");
  await p.evaluate(`setTimeout(() => { throw new TypeError("Cart total is NaN") })`);
  await p.waitForTimeout(100);

  const sent = (await p.evaluate(`(async () => {
    const capture = await fb.capture({ element: document.getElementById("target") });
    return fb.send({ kind: "bug", text: "Paying does nothing", capture });
  })()`)) as { id: string; status: string };
  assert.equal(sent.status, "New");

  const report = readReport(saved.get(sent.id));
  assert.equal(report.text, "Paying does nothing");
  assert.equal(report.user.id, "ann");
  assert.equal(report.page, "/");
  assert.equal(report.appVersion, "1.2.3");
  assert.match(report.device ?? "", /420x700/);
  assert.equal(report.mark?.kind, "item");
  assert.equal(report.mark?.selector, "#target");
  assert.ok(report.errors?.some((e) => e.message === "Cart total is NaN" && e.kind === "TypeError"), "keeps the page's recent errors");
  assert.ok(report.screenshot?.startsWith("data:image/jpeg;base64,"));
  const stored = JSON.stringify(saved.get(sent.id));
  for (const typed of ["WWWWWWW", "hunter22", "MMMMMMM"]) assert.ok(!stored.includes(typed), `${typed} isn't in the report`);

  const hidden = await darkPixels(p, report.screenshot as string);
  assert.deepEqual(hidden, { name: 0, pw: 0, about: 0 }, "no typed text in the screenshot");

  // The same page with hideText off: typed text shows, the password still never does.
  const shown = await darkPixels(p, (await p.evaluate(`fbShowText.capture()`) as { screenshot: string }).screenshot);
  assert.ok(shown.name! > 50, `typed text shows when hideText is off: ${JSON.stringify(shown)}`);
  assert.equal(shown.pw, 0, "password fields are always blank");

  // The user's own inbox, and a reply.
  const mine = (await p.evaluate(`fb.mine()`)) as { id: string }[];
  assert.deepEqual(mine.map((r) => r.id), [sent.id]);
  const replied = (await p.evaluate(`fb.reply(${JSON.stringify(sent.id)}, "Still broken")`)) as { replies: { text: string; visibility: string }[] };
  assert.deepEqual(replied.replies.map((r) => [r.text, r.visibility]), [["Still broken", "public"]]);
  await p.context().close();
});

test("point-at picks an item with a click and an area with a drag", async () => {
  const p = await open();
  const target = await p.locator("#target").boundingBox();
  assert.ok(target);
  await p.evaluate(`void (window.picked = fb.pointAt())`);
  await p.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
  const item = (await p.evaluate(`window.picked.then((r) => r && { kind: r.kind, id: r.element.id })`)) as { kind: string; id: string };
  assert.deepEqual(item, { kind: "item", id: "target" });
  assert.equal(await p.locator("[data-reviewist-point]").count(), 0, "the shield goes away");

  await p.evaluate(`void (window.picked = fb.pointAt())`);
  await p.mouse.move(10, 10);
  await p.mouse.down();
  await p.mouse.move(200, 120, { steps: 5 });
  await p.mouse.up();
  const area = (await p.evaluate(`window.picked.then(async (r) => ({ kind: r.kind, box: r.box, mark: (await fb.capture({ ...r, screenshot: false })).mark }))`)) as {
    kind: string;
    box: { width: number; height: number };
    mark: { kind: string; width: number };
  };
  assert.equal(area.kind, "box");
  assert.equal(area.mark.kind, "box");
  assert.equal(Math.round(area.box.width), 190);

  await p.evaluate(`void (window.picked = fb.pointAt())`);
  await p.keyboard.press("Escape");
  assert.equal(await p.evaluate(`window.picked`), undefined);
  await p.context().close();
});

test("point-at outlines the item under the mouse before it's clicked, without touching the page", async () => {
  const p = await open();
  const target = await p.locator("#target").boundingBox();
  assert.ok(target);
  const before = await p.evaluate(`document.querySelector("#target").outerHTML`);
  await p.evaluate(`void (window.picked = fb.pointAt())`);
  await p.mouse.move(target.x + target.width / 2, target.y + target.height / 2, { steps: 3 });
  const hover = p.locator("[data-reviewist-hover]");
  await hover.waitFor({ state: "visible" });
  await p.waitForTimeout(200);
  const box = await hover.boundingBox();
  assert.ok(box);
  assert.ok(box.x < target.x && box.y < target.y && box.x + box.width > target.x + target.width, "the outline sits just outside the item");
  assert.equal(await p.evaluate(`document.querySelector("#target").outerHTML`), before, "the app's element is unchanged");
  await p.mouse.down();
  assert.equal(await hover.isVisible(), false, "hidden once pressed");
  await p.mouse.up();
  assert.equal(await p.locator("[data-reviewist-hover]").count(), 0, "gone with the shield");
  await p.context().close();
});
