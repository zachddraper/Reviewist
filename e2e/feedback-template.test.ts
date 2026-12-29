// Full flow from the v1.1 plan's step 3: a sample React app uses the built template
// (`reviewist/feedback/react`) end to end on phone and desktop sizes: the Report button stays
// above the app's tab bar, a user reports a bug pointing at the Pay button, sees it in My
// reports and replies; a reviewer sees it on the review page, sets its status and replies to
// the user and internally; the user sees only what's meant for them. Runs the built package.
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { type Browser, type BrowserContext, chromium, type Page } from "playwright";
import { type FeedbackStore, readReport } from "../src/modules/feedback/index.ts";
import { freePort, root } from "./helpers.ts";

const dist = path.join(root, "dist", "feedback");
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
  feedbackHandler(options: { store: FeedbackStore; identify: (request: Request) => { id: string; name?: string; reviewer?: boolean } | null }): (request: Request) => Promise<Response>;
};

let server: http.Server;
let browser: Browser;
let url: string;
let bundle = "";
const shots = process.env.TEMPLATE_SHOTS;

const page = `<!doctype html><html><head><title>Sample</title><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<style>body{margin:0;font:16px system-ui;background:#f3f4f6;color:#111827} header{display:flex;justify-content:space-between;align-items:center;padding:12px 16px;background:#fff}
h1{font-size:17px;margin:0} main{padding:16px} #pay{padding:12px 20px;font-size:16px} input{display:block;margin:12px 0;font-size:16px;padding:8px}
nav.tabs{position:fixed;left:0;right:0;bottom:0;height:84px;background:#fff;border-top:1px solid #ddd;display:flex;align-items:center;justify-content:center;font-size:12px}</style>
</head><body><div id="root"></div><script type="module" src="/app.js"></script></body></html>`;

before(async () => {
  for (const f of ["index.js", "server.js", "react.js"]) if (!fs.existsSync(path.join(dist, f))) throw new Error("Build first: npm run build");
  const out = await build({
    entryPoints: [path.join(root, "e2e/fixtures/template-app/app.mjs")],
    bundle: true,
    format: "esm",
    write: false,
    logLevel: "warning",
    define: { "process.env.NODE_ENV": '"development"' },
    alias: { "reviewist/feedback/react": path.join(dist, "react.js") },
  });
  bundle = out.outputFiles[0]?.text ?? "";
  const { feedbackHandler } = (await import(pathToFileURL(path.join(dist, "server.js")).href)) as ServerPart;
  const handler = feedbackHandler({
    store,
    identify: (req) => {
      const who = /\buser=(\w+)/.exec(req.headers.get("cookie") ?? "")?.[1];
      if (who === "ann") return { id: "ann", name: "Ann Lee" };
      if (who === "rita") return { id: "rita", name: "Rita", reviewer: true };
      return null;
    },
  });
  const port = await freePort();
  server = http.createServer((req, res) => {
    const u = new URL(req.url ?? "/", `http://127.0.0.1:${port}`);
    if (u.pathname === "/app.js") {
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      return void res.end(bundle);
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

const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 };
const desktop = { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 };

async function open(user: string, size: typeof phone | typeof desktop, query = "", colorScheme: "light" | "dark" = "light"): Promise<{ p: Page; c: BrowserContext }> {
  const c = await browser.newContext({ ...size, colorScheme });
  await c.addCookies([{ name: "user", value: user, url }]);
  const p = await c.newPage();
  const errors: string[] = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(url + query);
  await p.waitForFunction("window.ready === true");
  return { p, c };
}

const shot = async (p: Page, name: string) => {
  if (shots) await p.screenshot({ path: path.join(shots, `${name}.png`) });
};
/** Clicks, or taps on a touch screen. */
const press = (p: Page, selector: string, touch: boolean) => (touch ? p.tap(selector) : p.click(selector));

for (const [name, size] of [["phone", phone], ["desktop", desktop]] as const) {
  test(`${name}: a user reports a bug pointing at an item, then sees it and replies in My reports`, async () => {
    saved.clear();
    const touch = name === "phone";
    const { p, c } = await open("ann", size);
    const button = p.locator(".report-button");
    await button.waitFor();
    // Above the app's own tab bar (84 px), never over it.
    const box = await button.boundingBox();
    assert.ok(box && box.y + box.height <= size.viewport.height - 84, `button at ${JSON.stringify(box)}`);
    assert.ok(box.height >= 44);
    await shot(p, `${name}-button`);

    await press(p, ".report-button", touch);
    await p.locator(".sheet").waitFor();
    // One fixed size for both tabs: My reports (empty here) keeps the Report tab's height, message centered.
    const sheetHeight = async () => (await p.locator(".sheet").boundingBox())?.height;
    const reportHeight = await sheetHeight();
    assert.equal(reportHeight, touch ? 441 : 427);
    await press(p, ".tab >> nth=1", touch);
    const empty = p.locator(".sheet .empty", { hasText: "No reports yet" });
    await empty.waitFor();
    assert.equal(await sheetHeight(), reportHeight);
    const [e, sc] = [await empty.boundingBox(), await p.locator(".sheet .scroll").boundingBox()];
    assert.ok(e && sc && Math.abs(e.y + e.height / 2 - (sc.y + sc.height / 2)) <= 1, "the empty message is centered");
    await shot(p, `${name}-mine-empty`);
    await press(p, ".tab >> nth=0", touch);
    await p.fill(".sheet textarea", "The Pay now button does nothing");
    await shot(p, `${name}-sheet`);
    await press(p, "text=Point at it", touch);
    await p.locator(".pointing").waitFor();
    assert.equal(await p.locator(".sheet").isVisible(), false, "the sheet hides while pointing");
    await shot(p, `${name}-pointing`);
    // The page is under the pointing shield now, so point at where the button is.
    const pay = await p.locator("#pay").boundingBox();
    assert.ok(pay);
    if (touch) await p.touchscreen.tap(pay.x + pay.width / 2, pay.y + pay.height / 2);
    else await p.mouse.click(pay.x + pay.width / 2, pay.y + pay.height / 2);
    await p.locator(".marked").waitFor();
    assert.match(await p.locator(".marked .what").innerText(), /Marked: button “Pay now”/);
    await shot(p, `${name}-marked`);
    // On a keyboard, Enter in the message box sends the report; on a phone, the Send button.
    if (touch) await press(p, ".sheet .btn.primary", touch);
    else await p.press(".sheet .form textarea", "Enter");
    await p.locator(".sent").waitFor();
    await shot(p, `${name}-sent`);

    const report = readReport([...saved.values()][0]);
    assert.equal(report.text, "The Pay now button does nothing");
    assert.equal(report.kind, "bug");
    assert.equal(report.user.id, "ann");
    assert.equal(report.appVersion, "2.4.1");
    assert.match(report.mark?.selector ?? "", /#pay/);
    assert.match(report.screenshot ?? "", /^data:image\/jpeg;base64,/);

    await press(p, "text=See my reports", touch);
    await p.locator(".sheet .row").first().waitFor();
    assert.match(await p.locator(".sheet .row").first().innerText(), /The Pay now button does nothing[\s\S]*New/);
    await press(p, ".sheet .row", touch);
    await p.locator(".sheet .report").waitFor();
    await p.fill(".reply-box textarea", "It happens every time");
    await press(p, ".reply-box .btn.primary", touch);
    await p.locator(".reply.own").waitFor();
    await shot(p, `${name}-my-report`);
    assert.equal(readReport([...saved.values()][0]).replies[0]?.text, "It happens every time");

    // Escape closes it; the user's own button opens My reports.
    await p.keyboard.press("Escape");
    await p.locator(".sheet").waitFor({ state: "detached" });
    await press(p, "#own", touch);
    await p.locator(".tab[aria-selected=true]", { hasText: "My reports" }).waitFor();
    await c.close();
  });

  test(`${name}: a reviewer sets the status and replies; the user sees only the public reply`, async () => {
    const touch = name === "phone";
    const { p, c } = await open("rita", size, "#review");
    await p.locator(".review .row").first().waitFor();
    if (touch) await press(p, ".review .row", touch);
    await p.locator(".detail").waitFor();
    assert.match(await p.locator(".detail .facts").innerText(), /Page[\s\S]*Device[\s\S]*App version\s*2\.4\.1[\s\S]*Marked[\s\S]*#pay/);
    await p.selectOption(".detail select", "In progress");
    await p.locator(".review .row .chip", { hasText: "In progress" }).waitFor({ state: "attached" });
    await press(p, "text=Internal note", touch);
    await p.fill(".reply-box textarea", "Repro'd on iOS only");
    // Enter sends.
    await p.press(".reply-box textarea", "Enter");
    await p.locator(".reply .tag", { hasText: "Internal" }).waitFor();
    await press(p, "text=Visible to the user", touch);
    await p.fill(".reply-box textarea", "Thanks! A fix is on the way.");
    await press(p, ".reply-box .btn.primary", touch);
    await p.locator(".reply", { hasText: "A fix is on the way" }).waitFor();
    await shot(p, `${name}-review`);
    await c.close();

    const user = await open("ann", size, "#inbox");
    await user.p.locator(".inline .row").first().waitFor();
    assert.match(await user.p.locator(".inline .row").first().innerText(), /Being looked at/);
    await press(user.p, ".inline .row", touch);
    await user.p.locator(".reply", { hasText: "A fix is on the way" }).waitFor();
    assert.equal(await user.p.locator(".reply", { hasText: "Repro'd on iOS only" }).count(), 0, "the internal note never reaches the user");
    await user.c.close();
  });
}

test("a user who isn't a reviewer gets no reports on the review page", async () => {
  const { p, c } = await open("ann", desktop, "#review");
  await p.locator(".review .failed").waitFor();
  assert.match(await p.locator(".review .failed").innerText(), /Only reviewers/);
  assert.equal(await p.locator(".review .row").count(), 0);
  await c.close();
});

test("dark mode follows the device, and enabled off leaves only the app", async () => {
  const { p, c } = await open("ann", phone, "", "dark");
  await p.tap(".report-button");
  const bg = await p.evaluate("getComputedStyle(document.querySelector(\"[data-reviewist-feedback]\").shadowRoot.querySelector(\".sheet\")).backgroundColor");
  assert.equal(bg, "rgb(10, 10, 10)");
  await shot(p, "phone-dark-sheet");
  await c.close();
  const off = await open("ann", desktop, "?off");
  await off.p.waitForTimeout(300);
  assert.equal(await off.p.locator("[data-reviewist-feedback]").count(), 0);
  assert.equal(await off.p.locator("#pay").count(), 1);
  await off.c.close();
});

test("phone: the open sheet is above a dev tool's badge kept last on the page, and the badge is back once it closes", async () => {
  const { p, c } = await open("ann", phone);
  await p.locator(".report-button").waitFor();
  // A stand-in for Reviewist's own R badge: the highest z-index, and always the page's last element.
  await p.evaluate(`(() => {
    const b = document.createElement("dev-badge");
    b.setAttribute("style", "all: initial; position: fixed; left: 16px; bottom: 120px; width: 36px; height: 36px; z-index: 2147483647; background: #000; display: block;");
    document.documentElement.append(b);
  })()`);
  const onTop = () => p.evaluate("document.elementFromPoint(34, 844 - 138)?.localName");
  assert.equal(await onTop(), "dev-badge");
  await p.tap(".report-button");
  await p.locator(".sheet").waitFor();
  assert.equal(await onTop(), "div", "the sheet's host covers the badge");
  assert.ok(await p.evaluate("document.querySelector('[data-reviewist-feedback]').matches(':popover-open')"));
  await p.tap(".icon-btn[aria-label=Close]");
  await p.locator(".sheet").waitFor({ state: "detached" });
  assert.equal(await onTop(), "dev-badge");
  await c.close();
});
