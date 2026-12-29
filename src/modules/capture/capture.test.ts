import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { pathToFileURL } from "node:url";
import { describeDevice } from "./client/device.ts";
import { CaptureError, capture, elementFrame, findComponent, locate, parsePageCapture, parseStack } from "./index.ts";
import { generatedLocation } from "./source-maps.ts";

// The native form expands Windows short names such as RUNNER~1.
const tmp = () => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), "rv-capture-")));

function write(dir: string, file: string, text: string) {
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), text);
}

const component = `import { x } from "./x";

export function OrderCard() {
  return (
    <section>
      <h2>Order</h2>
    </section>
  );
}
`;

/** A project with a source file, a "compiled" file whose line 2 maps to the source's line 6, and its map. */
function project(sectioned: boolean) {
  const dir = tmp();
  write(dir, "src/order-card.tsx", component);
  // Line 2, column 0 of the generated file is line 6 (index 5), column 6 of source 0.
  const inner = { version: 3, sources: [pathToFileURL(path.join(dir, "src/order-card.tsx")).href], names: [], mappings: ";AAKM" };
  const map = sectioned ? { version: 3, sections: [{ offset: { line: 0, column: 0 }, map: inner }] } : inner;
  write(dir, ".next/server/chunk.js", "// generated\nh2();\n//# sourceMappingURL=chunk.js.map\n");
  write(dir, ".next/server/chunk.js.map", JSON.stringify(map));
  return { dir, chunkUrl: pathToFileURL(path.join(dir, ".next/server/chunk.js")).href, map };
}

const noDev = () => Promise.reject(new Error("no dev server"));

test("reads Chromium and Safari stacks", () => {
  const chrome = parseStack(
    "Error: react-stack-top-frame\n    at exports.jsxDEV (http://h:3000/_next/a.js:211:33)\n    at Counter (http://h:3000/_next/b.js:255:215)\n    at Object.react_stack_bottom_frame (http://h:3000/_next/c.js:1:2)",
  );
  assert.deepEqual(chrome[1], { name: "Counter", url: "http://h:3000/_next/b.js", line: 255, column: 215 });
  const safari = parseStack("jsxDEV@http://h:3000/a.js:1:2\nCounter@http://h:3000/b.js:3:4\n@[native code]\nOrderRow@");
  assert.deepEqual(
    safari.map((f) => f.name),
    ["jsxDEV", "Counter"],
  );
});

test("picks the frame where an element was written, skipping React's own", () => {
  const stack =
    "Error: react-stack-top-frame\n    at fakeJSXCallSite (http://h/r.js:1:1)\n    at OrderRow (about://React/Server/file:///p/.next/s.js?18:141:264)\n    at Object.react_stack_bottom_frame (http://h/r.js:2:2)\n    at OrderCard (http://h/x.js:9:9)";
  assert.equal(elementFrame(stack, "OrderRow")?.line, 141);
  assert.equal(elementFrame(stack, "Missing")?.name, "OrderRow");
  assert.equal(elementFrame("Error\n    at Object.react_stack_bottom_frame (http://h/r.js:2:2)", "X"), undefined);
});

test("only reads files inside the project, and dev server paths", () => {
  const dir = tmp();
  write(dir, "a.js", "x");
  const inside = pathToFileURL(path.join(dir, "a.js")).href;
  assert.deepEqual(generatedLocation(`about://React/Server/${inside}?7`, dir), { kind: "file", file: path.join(dir, "a.js") });
  assert.equal(generatedLocation(pathToFileURL(path.join(os.tmpdir(), "elsewhere.js")).href, dir), undefined);
  assert.deepEqual(generatedLocation("http://100.64.0.7:3000/_next/a.js?v=1", dir), { kind: "dev", path: "/_next/a.js?v=1" });
  assert.equal(generatedLocation("http://h/__reviewist/overlay.js", dir), undefined);
  assert.equal(generatedLocation("webpack-internal:///./x.js", dir), undefined);
});

for (const sectioned of [false, true]) {
  test(`finds the file and line through ${sectioned ? "a sectioned" : "a plain"} source map on disk`, async () => {
    const { dir, chunkUrl } = project(sectioned);
    const stack = `Error\n    at jsxDEV (http://h/r.js:1:1)\n    at OrderCard (about://React/Server/${chunkUrl}?3:2:1)`;
    const found = await locate([{ name: "OrderCard", stack }, { name: "HomePage" }], { projectDir: dir, fetchDev: noDev });
    assert.deepEqual(found?.text, [
      "Component: OrderCard, inside HomePage",
      "File: src/order-card.tsx, line 6",
      "Snippet: lines 1 to 9",
    ]);
    assert.equal(found?.language, "tsx");
    assert.equal(found?.snippet, component.trimEnd());
  });
}

test("reads browser files and their maps from the dev server", async () => {
  const { dir, map } = project(false);
  const files: Record<string, string> = {
    "/_next/static/chunk.js": "// generated\nh2();\n//# sourceMappingURL=chunk.js.map",
    "/_next/static/chunk.js.map": JSON.stringify(map),
  };
  const fetched: string[] = [];
  const fetchDev = async (p: string) => {
    fetched.push(p);
    return files[p] ? { status: 200, body: Buffer.from(files[p] as string) } : { status: 404, body: Buffer.alloc(0) };
  };
  const stack = "OrderCard@http://100.64.0.7:3000/_next/static/chunk.js:2:1";
  const found = await locate([{ name: "OrderCard", stack }], { projectDir: dir, fetchDev });
  assert.equal(found?.text[1], "File: src/order-card.tsx, line 6");
  assert.deepEqual(fetched, ["/_next/static/chunk.js", "/_next/static/chunk.js.map"]);
});

test("without the exact line, uses the line where the component starts", async () => {
  const dir = tmp();
  write(dir, "src/order-card.tsx", component);
  write(dir, "node_modules/lib/order-card.js", "export function OrderCard() {}\n");
  // Safari leaves the file out of server component frames.
  const found = await locate([{ name: "OrderCard", stack: "OrderCard@\njsxDEV@http://h/r.js:1:1" }], { projectDir: dir, fetchDev: noDev });
  assert.equal(found?.text[1], "File: src/order-card.tsx, line 3, where OrderCard starts. The exact line couldn't be found.");
});

test("falls back to the components around the item, and says when a name is ambiguous", async () => {
  const dir = tmp();
  write(dir, "src/page.tsx", "const x = 1;\nexport default async function HomePage() {}\n");
  write(dir, "src/a.tsx", "export const Row = () => null;\n");
  write(dir, "src/b.tsx", "export class Row {}\n");
  assert.equal(findComponent(dir, "Row").length, 2);
  assert.deepEqual(findComponent(dir, "../etc"), []);
  const found = await locate([{ name: "Row" }, { name: "HomePage" }], { projectDir: dir, fetchDev: noDev });
  assert.equal(found?.text[0], "Component: HomePage");
  assert.equal(found?.text[1], "File: src/page.tsx, line 2, where HomePage starts. The exact line couldn't be found.");
  assert.match(found?.text[2] ?? "", /^The marked item is inside Row/);
  assert.match(found?.text[3] ?? "", /^Row is defined in more than one place: src\/a.tsx:1, src\/b.tsx:1$/);
  const nothing = await locate([{ name: "Nowhere" }], { projectDir: dir, fetchDev: noDev });
  assert.deepEqual(nothing?.text, ["Component: Nowhere", "File: not found in the project's source."]);
});

const valid = () => ({
  page: "/orders?x=1",
  device: "iPhone, Safari 27.2, 390x844 at 3x",
  mark: { kind: "item", x: 1, y: 2, width: 3, height: 4, viewport: "390x844", selector: "main > h2" },
  components: [{ name: "OrderCard", stack: "at OrderCard (http://h/a.js:1:1)" }],
  html: "<h2>Order</h2>",
});

test("checks everything a page sends", () => {
  assert.deepEqual(parsePageCapture(valid()), valid());
  const bad: [string, unknown][] = [
    ["not an object", "x"],
    ["page with an address", { ...valid(), page: "http://evil/" }],
    ["mark kind", { ...valid(), mark: { ...valid().mark, kind: "circle" } }],
    ["viewport", { ...valid(), mark: { ...valid().mark, viewport: "big" } }],
    ["position", { ...valid(), mark: { ...valid().mark, x: "1" } }],
    ["components", { ...valid(), components: "OrderCard" }],
    ["too many components", { ...valid(), components: Array.from({ length: 13 }, () => ({ name: "A" })) }],
    ["stack", { ...valid(), components: [{ name: "A", stack: "x".repeat(20_001) }] }],
    ["screenshot", { ...valid(), screenshot: "data:image/png;base64,AAAA" }],
    ["html", { ...valid(), html: 5 }],
  ];
  for (const [what, value] of bad) assert.throws(() => parsePageCapture(value), CaptureError, what);
});

test("adds version, commit and uncommitted changes, and keeps only a real JPEG", async () => {
  const dir = tmp();
  write(dir, "package.json", JSON.stringify({ version: "1.4.0" }));
  write(dir, "src/order-card.tsx", component);
  const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: dir, stdio: "ignore" });
  git("init", "-q");
  git("add", "-A");
  git("commit", "-qm", "x");
  const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]);
  const page = parsePageCapture({ ...valid(), components: [{ name: "OrderCard" }], screenshot: `data:image/jpeg;base64,${jpeg.toString("base64")}` });
  const clean = await capture(page, { projectDir: dir, fetchDev: noDev });
  assert.equal(clean.fields.appVersion, "1.4.0");
  assert.match(clean.fields.commit ?? "", /^[0-9a-f]{7,}$/);
  assert.match(clean.fields.codeLocation ?? "", /\nCommit: [0-9a-f]+, no uncommitted changes$/);
  assert.equal(clean.fields.screenshot, "screenshot.jpg");
  assert.deepEqual(Buffer.from(clean.files["screenshot.jpg"] as Uint8Array), jpeg);
  assert.equal(clean.fields.mark?.selector, "main > h2");

  write(dir, "src/order-card.tsx", `${component}// changed\n`);
  const notJpeg = parsePageCapture({ ...valid(), components: undefined, screenshot: "data:image/jpeg;base64,PHNjcmlwdD4=" });
  const dirty = await capture(notJpeg, { projectDir: dir, fetchDev: noDev });
  assert.match(dirty.fields.codeLocation ?? "", /^Commit: [0-9a-f]+, with uncommitted changes$/);
  assert.equal(dirty.fields.screenshot, undefined);
  assert.deepEqual(dirty.files, {});
});

test("describes the device", () => {
  const iphone =
    "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/150.0.7000.1 Mobile/15E148 Safari/604.1";
  assert.equal(describeDevice(iphone, 390, 844, 3), "iPhone, Chrome 150.0, 390x844 at 3x");
  const safari = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.2 Mobile/15E148 Safari/604.1";
  assert.equal(describeDevice(safari, 390, 844, 3), "iPhone, Safari 27.2, 390x844 at 3x");
  const windows = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36 Edg/150.0.0.0";
  assert.equal(describeDevice(windows, 1280, 720, 1), "Windows, Edge 150.0, 1280x720");
  const ipad = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Safari/605.1.15";
  assert.equal(describeDevice(ipad, 820, 1180, 2, 5), "iPad, Safari 27.0, 820x1180 at 2x");
});

test("a page's error is checked like the rest of what it sends (step 6)", () => {
  const base = { page: "/", device: "d", mark: { kind: "item", x: 1, y: 2, width: 3, height: 4, viewport: "390x844" } };
  assert.deepEqual(parsePageCapture({ ...base, error: { kind: "Runtime Error", message: "Boom", stack: "Error: Boom", location: "src/a.tsx (8:21)" } }).error, {
    message: "Boom",
    kind: "Runtime Error",
    stack: "Error: Boom",
    location: "src/a.tsx (8:21)",
  });
  assert.throws(() => parsePageCapture({ ...base, error: { message: "" } }), CaptureError);
  assert.throws(() => parsePageCapture({ ...base, error: { message: "x".repeat(5000) } }), CaptureError);
  assert.throws(() => parsePageCapture({ ...base, error: "Boom" }), CaptureError);
});

test("a note about an error points at where it was thrown, with its stack mapped to the source", async () => {
  const { dir, chunkUrl } = project(false);
  const page = parsePageCapture({
    page: "/",
    device: "d",
    mark: { kind: "item", x: 1, y: 2, width: 3, height: 4, viewport: "390x844" },
    error: { kind: "Runtime Error", message: "Boom", stack: `Error: Boom\n    at OrderCard (about://React/Server/${chunkUrl}?3:2:1)\n    at lib (http://h/_next/lib.js:1:1)\n    at lib2 (http://h/_next/lib.js:2:1)` },
  });
  const c = await capture(page, { projectDir: dir, fetchDev: noDev });
  assert.equal(c.fields.error, "Runtime Error: Boom\n    at OrderCard (src/order-card.tsx:6)\n    … 2 frames in the framework or libraries");
  assert.match(c.fields.codeLocation ?? "", /^File: src\/order-card\.tsx, line 6, where the error was thrown/);
  assert.match(c.fields.snippet ?? "", /<h2>Order<\/h2>/);
  // Next.js's popup names the place itself, relative to the project.
  const named = await capture({ ...page, error: { message: "Boom", location: "src/order-card.tsx (3:1)" } }, { projectDir: dir, fetchDev: noDev });
  assert.match(named.fields.codeLocation ?? "", /^File: src\/order-card\.tsx, line 3,/);
  assert.equal(named.fields.error, "Boom");
});

test("the overlay and the feedback package read the page and device through capture alone", () => {
  // One core for marking and capture (decision 0030): neither keeps its own copy.
  for (const file of ["../overlay/client/main.ts", "../feedback/client.ts"]) {
    const source = fs.readFileSync(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(source, /location\.pathname|navigator\.userAgent/, file);
    assert.match(source, /pageNow\(\)/, file);
    assert.match(source, /deviceNow\(\)/, file);
  }
});
