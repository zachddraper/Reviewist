import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { matchesSearch, statusChips } from "../inbox/shared.ts";
import { cssValue, firstLine, safePicture, spotFor, themeCss, when } from "./index.ts";

const view = { width: 390, height: 844 };

test("the Report button sits 16 px in, plus the offset", () => {
  assert.deepEqual(spotFor({ width: 104, view }), { bottom: 16, side: 16 });
  assert.deepEqual(spotFor({ width: 104, view, offset: { bottom: 84, right: 4 } }), { bottom: 100, side: 20 });
  assert.deepEqual(spotFor({ width: 104, view, side: "left", offset: { left: 10, right: 99 } }), { bottom: 16, side: 26 });
  assert.deepEqual(spotFor({ width: 104, view, offset: { bottom: -5 } }), { bottom: 16, side: 16 }, "a negative offset counts as none");
});

test("the Report button lifts above the app's bars it would cover", () => {
  const tabBar = { left: 0, right: 390, top: 760, bottom: 844 };
  assert.equal(spotFor({ width: 104, view, avoid: [tabBar] }).bottom, 844 - 760 + 8);
  // A floating button above the tab bar, on the same side: the Report button goes above both.
  const fab = { left: 310, right: 374, top: 680, bottom: 744 };
  assert.equal(spotFor({ width: 104, view, avoid: [fab, tabBar] }).bottom, 844 - 680 + 8);
  // One on the other side doesn't move it.
  assert.equal(spotFor({ width: 104, view, avoid: [{ left: 16, right: 80, top: 780, bottom: 830 }] }).bottom, 16);
  // Never off the top of the screen.
  assert.equal(spotFor({ width: 104, view, avoid: [{ left: 0, right: 390, top: 0, bottom: 844 }] }).bottom, 844 - 44 - 16);
});

test("theme: light, dark or following the device, and values that can't break out of their rule", () => {
  const auto = themeCss();
  assert.match(auto, /--rvf-bg: #fff;/);
  assert.match(auto, /@media \(prefers-color-scheme: dark\) \{ :host \{[^}]*--rvf-bg: #0a0a0a;/);
  assert.doesNotMatch(themeCss({ mode: "light" }), /#0a0a0a|@media/);
  assert.doesNotMatch(themeCss({ mode: "dark" }), /--rvf-bg: #fff;/);
  const own = themeCss({ accent: "#e11d48", radius: 20, font: "Inter, sans-serif", dark: { bg: "#000" } });
  assert.match(own, /--rvf-accent: #e11d48;.*--rvf-accent: #e11d48;/s);
  assert.match(own, /--rvf-radius: 20px;/);
  assert.match(own, /--rvf-font: Inter, sans-serif;/);
  assert.match(own, /--rvf-bg: #000;/);
  for (const bad of ["red; } body { display: none", "url(x)}", "</style>", "a/*b"]) assert.equal(cssValue(bad), undefined, bad);
  assert.doesNotMatch(themeCss({ accent: "red; } * { display:none" }), /display:none/);
  assert.match(themeCss({ radius: 999 }), /--rvf-radius: 40px;/);
});

test("text helpers", () => {
  const now = new Date(2026, 11, 15, 12, 0);
  assert.match(when(new Date(2026, 11, 15, 9, 41).toISOString(), now, "en-US"), /^Today 9:41/);
  assert.equal(when(new Date(2026, 11, 14, 23, 0).toISOString(), now, "en-US"), "Yesterday");
  assert.equal(when(new Date(2026, 11, 9).toISOString(), now, "en-US"), "Dec 9");
  assert.equal(when(new Date(2025, 11, 9).toISOString(), now, "en-US"), "Dec 9, 2025");
  assert.equal(when("not a date", now), "");
  assert.equal(firstLine("  one\ntwo"), "one");
  assert.equal(safePicture("data:image/jpeg;base64,AAAA"), "data:image/jpeg;base64,AAAA");
  assert.equal(safePicture("https://example.com/s.jpg"), "https://example.com/s.jpg");
  assert.equal(safePicture("/shots/1.jpg"), "/shots/1.jpg");
  for (const bad of ["javascript:alert(1)", "data:text/html;base64,AAAA", "//evil.example/x.jpg", "http://plain.example/x.jpg", "data:image/svg+xml;base64,AAAA"]) assert.equal(safePicture(bad), undefined, bad);
});

test("the notes panel's list rules, shared with the template", () => {
  assert.equal(matchesSearch("", ["x"]), true);
  assert.equal(matchesSearch(" PAY ", ["The Pay now button", undefined]), true);
  assert.equal(matchesSearch("refund", ["The Pay now button", undefined]), false);
  const items = [{ s: "New" }, { s: "New" }, { s: "Closed" }];
  assert.deepEqual(statusChips(items, ["New", "In progress", "Closed"], (i) => i.s), [
    { status: "", count: 3 },
    { status: "New", count: 2 },
    { status: "Closed", count: 1 },
  ]);
  assert.deepEqual(statusChips(items, ["New", "In progress"], (i) => i.s, "In progress").map((c) => c.status), ["", "New", "In progress"]);
});

test("the template shows people's words as text, never as markup", () => {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)));
  const files = [path.join(dir, "client.tsx"), ...fs.readdirSync(path.join(dir, "client")).map((f) => path.join(dir, "client", f))];
  for (const f of files) assert.doesNotMatch(fs.readFileSync(f, "utf8"), /dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML/, f);
});

test("a reply Claude wrote says AI beside its name, for the reviewer and for the user", async () => {
  // Node can't read .tsx by itself, so the piece is bundled first, with React left outside.
  const out = await build({
    entryPoints: [fileURLToPath(new URL("./client/bits.tsx", import.meta.url))],
    bundle: true,
    format: "cjs",
    platform: "node",
    jsx: "automatic",
    external: ["react", "react/jsx-runtime"],
    write: false,
    logLevel: "warning",
  });
  const load = createRequire(import.meta.url);
  // React's types would give every file here empty browser types, so it's loaded without them.
  const { createElement } = load("react") as { createElement(piece: unknown, props: object): unknown };
  const { renderToStaticMarkup } = load("react-dom/server") as { renderToStaticMarkup(element: unknown): string };
  const made = { exports: {} as { Replies: unknown } };
  new Function("module", "exports", "require", out.outputFiles[0]!.text)(made, made.exports, load);
  const at = "2027-01-01T10:00:00.000Z";
  const replies = [
    { by: "Rae", at, text: "one", author: "developer", visibility: "public" },
    { by: "Claude, for Rae", at, text: "two", author: "agent", visibility: "public" },
    { by: "Claude, for Rae", at, text: "three", author: "agent", visibility: "internal" },
    { by: "Ann", at, text: "four", author: "user", visibility: "public" },
  ];
  for (const ownAuthor of ["developer", "user"]) {
    const html = renderToStaticMarkup(createElement(made.exports.Replies, { replies, ownAuthor, youLabel: "You" }));
    const tags = html.split(/<div class="reply[ "]/).slice(1).map((r) => [...r.matchAll(/<span class="tag[^"]*">([^<]+)</g)].map((m) => m[1]));
    assert.deepEqual(tags, [[], ["AI"], ["AI", "Internal"], []]);
  }
});
