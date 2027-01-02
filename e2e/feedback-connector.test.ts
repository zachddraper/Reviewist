// Full flow from the v1.2 plan's step 5, with the built package: a reviewer allows Claude on the
// connector's own page, Claude replies to a report, the reviewer and the user both see that an AI
// wrote it, and Disconnect on the review page ends Claude's access. On phone and desktop, light
// and dark, with the sizes and colors of the Figma page "Claude connector (v1.2)".
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import http from "node:http";
import path from "node:path";
import { after, before, test } from "node:test";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";
import { type Browser, type BrowserContext, chromium, type Page } from "playwright";
import type { AccessStore } from "../src/modules/feedback-connector/index.ts";
import type { FeedbackPerson, FeedbackStore } from "../src/modules/feedback/index.ts";
import { freePort, root } from "./helpers.ts";

type Handler = (request: Request) => Promise<Response>;
type Saved = { id: string; user: { id: string }; replies: unknown[]; status: string };

const dist = path.join(root, "dist", "feedback");
const copy = <T>(v: T) => structuredClone(v);
const saved = new Map<string, Saved>();
const store = {
  async create(report: object) {
    const id = String(saved.size + 1);
    saved.set(id, copy({ ...report, id }) as Saved);
    return id;
  },
  async list(query: { userId?: string }) {
    return [...saved.values()].filter((r) => query.userId === undefined || r.user.id === query.userId).map(copy);
  },
  async get(id: string) {
    return copy(saved.get(id));
  },
  async reply(id: string, reply: unknown) {
    saved.get(id)!.replies.push(copy(reply));
  },
  async setStatus(id: string, status: string) {
    saved.get(id)!.status = status;
  },
} as unknown as FeedbackStore;
const rows = new Map<string, string>();
const access: AccessStore = {
  async save(key, value) {
    rows.set(key, value);
  },
  async read(key) {
    return rows.get(key) ?? null;
  },
  async take(key) {
    const value = rows.get(key) ?? null;
    rows.delete(key);
    return value;
  },
};
const people: Record<string, FeedbackPerson> = { ann: { id: "ann", name: "Ann Lee" }, rita: { id: "rita", name: "Rita", reviewer: true } };
const identify = (req: Request) => people[/\buser=(\w+)/.exec(req.headers.get("cookie") ?? "")?.[1] ?? ""] ?? null;

let server: http.Server;
let browser: Browser;
let site: string;
let connector: string;
const shots = process.env.TEMPLATE_SHOTS;

const page = `<!doctype html><html><head><title>Sample</title><meta name="viewport" content="width=device-width, initial-scale=1">
<style>body{margin:0;font:16px system-ui} header{padding:12px 16px} nav.tabs{position:fixed;left:0;right:0;bottom:0;height:84px;background:#fff}</style>
</head><body><div id="root"></div><script type="module" src="/app.js"></script></body></html>`;

before(async () => {
  const out = await build({
    entryPoints: [path.join(root, "e2e/fixtures/template-app/app.mjs")],
    bundle: true,
    format: "esm",
    write: false,
    logLevel: "warning",
    define: { "process.env.NODE_ENV": '"development"' },
    alias: { "reviewist/feedback/react": path.join(dist, "react.js") },
  });
  const bundle = out.outputFiles[0]?.text ?? "";
  const from = async (file: string) => (await import(pathToFileURL(path.join(dist, file)).href)) as Record<string, (options: object) => Handler>;
  const feedback = (await from("server.js")).feedbackHandler!({ store, identify });
  const claude = (await from("connector.js")).claudeConnector!({ store, access, identify, person: (id: string) => people[id] ?? null, signIn: "/sign-in" });

  const port = await freePort();
  site = `http://127.0.0.1:${port}`;
  connector = `${site}/api/feedback/claude`;
  server = http.createServer((req, res) => {
    const u = new URL(req.url ?? "/", site);
    const handler = u.pathname === "/api/feedback" ? feedback : u.pathname.startsWith("/api/feedback/claude") ? claude : undefined;
    if (!handler) {
      const js = u.pathname === "/app.js";
      res.writeHead(200, { "content-type": `text/${js ? "javascript" : "html"}; charset=utf-8` });
      return void res.end(js ? bundle : page);
    }
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => chunks.push(c));
    req.on("end", async () => {
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) if (typeof v === "string") headers.set(k, v);
      const r = await handler(new Request(u, { method: req.method ?? "GET", headers, ...(chunks.length && req.method !== "GET" ? { body: Buffer.concat(chunks) } : {}) }));
      res.writeHead(r.status, Object.fromEntries(r.headers));
      res.end(Buffer.from(await r.arrayBuffer()));
    });
  });
  await new Promise<void>((resolve) => server.listen(port, "127.0.0.1", resolve));
  browser = await chromium.launch({ args: ["--proxy-server=direct://", "--proxy-bypass-list=*"] });
});

after(async () => {
  await browser?.close();
  server?.closeAllConnections();
  server?.close();
});

const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const desktop = { viewport: { width: 1280, height: 800 } };
const colors = {
  light: { page: "rgb(245, 245, 245)", card: "rgb(255, 255, 255)", allow: "rgb(23, 23, 23)", soft: "rgb(245, 245, 245)", accent: "rgb(47, 111, 219)", warn: "rgb(178, 106, 0)" },
  dark: { page: "rgb(0, 0, 0)", card: "rgb(10, 10, 10)", allow: "rgb(237, 237, 237)", soft: "rgb(26, 26, 26)", accent: "rgb(91, 141, 239)", warn: "rgb(224, 160, 64)" },
};

/** What Claude does on its side: register, and later trade the code it got for a pass. */
async function claudeClient() {
  const back = `${site}/callback`;
  const verifier = "v".repeat(43);
  const form = (v: Record<string, string>) => ({ method: "POST", body: new URLSearchParams(v) });
  const registered = await fetch(`${connector}/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "Claude", redirect_uris: [back] }) });
  const { client_id } = (await registered.json()) as { client_id: string };
  const ask = new URLSearchParams({ client_id, redirect_uri: back, response_type: "code", code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256" });
  let pass = "";
  const call = (name: string, args: object) =>
    fetch(connector, {
      method: "POST",
      headers: { authorization: `Bearer ${pass}`, "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
    });
  return {
    link: `${connector}/authorize?${ask}`,
    async finish(returned: string) {
      const code = new URL(returned).searchParams.get("code")!;
      const res = await fetch(`${connector}/token`, form({ grant_type: "authorization_code", client_id, code, code_verifier: verifier, redirect_uri: back }));
      pass = ((await res.json()) as { access_token: string }).access_token;
    },
    call,
  };
}

const css = (p: Page, selector: string, name: string) => p.locator(selector).first().evaluate((el, n) => (globalThis as unknown as { getComputedStyle(e: unknown): { getPropertyValue(k: string): string } }).getComputedStyle(el).getPropertyValue(n), name);
const shot = async (p: Page, name: string) => {
  if (shots) await p.screenshot({ path: path.join(shots, `${name}.png`) });
};

for (const [size, view] of [["phone", phone], ["desktop", desktop]] as const) {
  for (const mode of ["light", "dark"] as const) {
    test(`${size}, ${mode}: allow Claude, see its reply marked AI on both sides, disconnect`, async () => {
      saved.clear();
      rows.clear();
      const touch = size === "phone";
      const want = colors[mode];
      const as = async (user?: string): Promise<{ p: Page; c: BrowserContext }> => {
        const c = await browser.newContext({ ...view, colorScheme: mode });
        if (user) await c.addCookies([{ name: "user", value: user, url: site }]);
        return { p: await c.newPage(), c };
      };
      const press = (p: Page, selector: string) => (touch ? p.tap(selector) : p.click(selector));
      const sent = await fetch(`${site}/api/feedback`, { method: "POST", headers: { "content-type": "application/json", cookie: "user=ann" }, body: JSON.stringify({ action: "send", kind: "bug", text: "The Pay now button does nothing" }) });
      assert.equal(sent.status, 201);

      // No connection yet: the review page has no word about Claude.
      const reviewer = await as("rita");
      const review = `${site}/?claude=/api/feedback/claude#review`;
      await reviewer.p.goto(review);
      await reviewer.p.locator(".review .row").first().waitFor();
      assert.equal(await reviewer.p.locator(".claude-bar").count(), 0);

      const claude = await claudeClient();
      const out = await as();
      await out.p.goto(claude.link);
      assert.equal(await out.p.locator("h1").innerText(), "Sign in first");
      await shot(out.p, `${size}-${mode}-claude-sign-in`);
      await out.c.close();

      const { p } = reviewer;
      await p.goto(claude.link);
      assert.equal(await p.locator("h1").innerText(), "Let “Claude” read and answer your users' reports as Rita?");
      assert.equal(await css(p, "body", "background-color"), want.page);
      assert.equal(await css(p, "main", "background-color"), want.card);
      assert.equal(await css(p, "button.main", "background-color"), want.allow);
      assert.equal(await css(p, ".warn", "color"), want.warn);
      const card = (await p.locator("main").boundingBox())!;
      assert.equal(card.width, touch ? 358 : 440);
      const [deny, allow] = [(await p.locator("button >> nth=0").boundingBox())!, (await p.locator("button >> nth=1").boundingBox())!];
      assert.ok(deny.height >= 44 && allow.height >= 44 && deny.y === allow.y && deny.x < allow.x, "side by side, Allow on the right");
      assert.ok(await p.evaluate("document.documentElement.scrollWidth <= innerWidth"), "nothing runs off the side");
      await shot(p, `${size}-${mode}-claude-allow`);
      await press(p, "text=/^Allow$/");
      await p.waitForURL(/\/callback\?/);
      await claude.finish(p.url());

      const replied = await claude.call("reply_to_user", { id: "1", text: "Thanks! A fix is on the way." });
      assert.equal(replied.status, 200);
      assert.match(await replied.text(), /Sent\. The user sees it/);

      await p.goto(review);
      const bar = p.locator(".claude-bar");
      await bar.waitFor();
      assert.match(await bar.innerText(), /^Claude can read and answer these\s+Disconnect$/);
      assert.equal((await bar.boundingBox())!.height, 44);
      assert.equal(await css(p, ".claude-bar", "background-color"), want.soft);
      await shot(p, `${size}-${mode}-claude-bar`);
      if (touch) await p.tap(".review .row");
      const tagged = async (on: Page) => {
        const reply = on.locator(".reply", { hasText: "A fix is on the way" });
        await reply.waitFor();
        assert.match(await reply.locator(".who").innerText(), /^Claude, for Rita\s+AI\s+Today/);
        assert.equal(await css(on, ".reply .tag.ai", "color"), want.accent);
      };
      await tagged(p);
      await shot(p, `${size}-${mode}-claude-reply`);

      const user = await as("ann");
      await user.p.goto(`${site}/#inbox`);
      await user.p.locator(".inline .row").first().waitFor();
      await press(user.p, ".inline .row");
      await tagged(user.p);
      await shot(user.p, `${size}-${mode}-claude-reply-user`);
      await user.c.close();

      if (touch) await p.tap(".back");
      await press(p, ".claude-bar button");
      await p.locator(".claude-bar", { hasText: "Claude is disconnected" }).waitFor();
      assert.equal(await p.locator(".claude-bar button").count(), 0);
      assert.equal((await claude.call("list_reports", {})).status, 401, "Claude's access ended at once");
      await p.reload();
      await p.locator(".review .row").first().waitFor();
      await p.waitForLoadState("networkidle");
      assert.equal(await p.locator(".claude-bar").count(), 0, "gone the next time the page opens");
      await reviewer.c.close();
    });
  }
}
