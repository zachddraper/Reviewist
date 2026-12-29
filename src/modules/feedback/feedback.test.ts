import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { feedbackApi, FeedbackError } from "./api.ts";
import { githubIssuesStore } from "./github-store.ts";
import { type FeedbackPerson, feedbackHandler } from "./handler.ts";
import { issueBody, noMentions, readReportMeta } from "./issue.ts";
import { forUser, type NewReport, readReport, ReportError, reportSchemaVersion, userStatusOf } from "./report.ts";
import type { FeedbackStore } from "./store.ts";
import { memoryStore } from "./test-store.ts";

const ann: FeedbackPerson = { id: "u-ann", name: "Ann" };
const bob: FeedbackPerson = { id: "u-bob", name: "Bob" };
const rev: FeedbackPerson = { id: "u-dev", name: "Dev", reviewer: true };
const people: Record<string, FeedbackPerson> = { ann, bob, rev };

const jpeg = "data:image/jpeg;base64,/9j/4AAQ";

function setup(store: FeedbackStore = memoryStore()) {
  const errors: unknown[] = [];
  const handle = feedbackHandler({ store, identify: (r) => people[r.headers.get("x-who") ?? ""] ?? null, onError: (e) => errors.push(e) });
  async function call(who: string | undefined, method: string, body?: unknown, query = "", headers: Record<string, string> = {}) {
    const res = await handle(
      new Request(`https://app.example/api/feedback${query}`, {
        method,
        headers: { ...(who ? { "x-who": who } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}), ...headers },
        ...(body !== undefined ? { body: typeof body === "string" ? body : JSON.stringify(body) } : {}),
      }),
    );
    return { status: res.status, data: (await res.json()) as Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  }
  const send = (who: string, extra: Record<string, unknown> = {}) => call(who, "POST", { action: "send", kind: "bug", text: "The save button does nothing", ...extra });
  return { store, call, send, errors };
}

describe("feedback route: input checks", () => {
  const bad: [string, Record<string, unknown>, RegExp][] = [
    ["unknown action", { action: "delete" }, /action must be/],
    ["missing kind", { action: "send", text: "x" }, /kind must be bug or change/],
    ["wrong kind", { action: "send", kind: "idea", text: "x" }, /kind must be/],
    ["empty text", { action: "send", kind: "bug", text: "   " }, /text is empty/],
    ["text not text", { action: "send", kind: "bug", text: 5 }, /text must be text/],
    ["text too long", { action: "send", kind: "bug", text: "x".repeat(20_001) }, /at most 20000/],
    ["capture not object", { action: "send", kind: "bug", text: "x", capture: [] }, /capture must be an object/],
    ["page without /", { action: "send", kind: "bug", text: "x", capture: { page: "https://evil.example/" } }, /capture.page must start with \//],
    ["page too long", { action: "send", kind: "bug", text: "x", capture: { page: `/${"a".repeat(2048)}` } }, /capture.page is longer/],
    ["device too long", { action: "send", kind: "bug", text: "x", capture: { device: "d".repeat(201) } }, /capture.device is longer/],
    ["app version", { action: "send", kind: "bug", text: "x", capture: { appVersion: 3 } }, /capture.appVersion/],
    ["mark kind", { action: "send", kind: "bug", text: "x", capture: { mark: { kind: "circle" } } }, /capture.mark.kind/],
    ["mark viewport", { action: "send", kind: "bug", text: "x", capture: { mark: { kind: "box", x: 1, y: 1, width: 1, height: 1, viewport: "big" } } }, /viewport must look like/],
    ["mark number", { action: "send", kind: "bug", text: "x", capture: { mark: { kind: "box", x: "1", y: 1, width: 1, height: 1, viewport: "1x1" } } }, /capture.mark.x must be a number/],
    ["screenshot not jpeg", { action: "send", kind: "bug", text: "x", capture: { screenshot: "data:image/svg+xml;base64,AAAA" } }, /must be a JPEG/],
    ["errors not list", { action: "send", kind: "bug", text: "x", capture: { errors: {} } }, /capture.errors must be a list/],
    ["too many errors", { action: "send", kind: "bug", text: "x", capture: { errors: Array.from({ length: 11 }, () => ({ message: "m" })) } }, /more than 10/],
    ["error without message", { action: "send", kind: "bug", text: "x", capture: { errors: [{ stack: "s" }] } }, /capture.errors\[0\].message is missing/],
    ["marked HTML", { action: "send", kind: "bug", text: "x", capture: { html: "<b>" } }, /capture.html isn't taken/],
    ["code location", { action: "send", kind: "bug", text: "x", capture: { codeLocation: "a.ts:1" } }, /isn't taken/],
    ["developer detail", { action: "send", kind: "bug", text: "x", developer: { snippet: "x" } }, /developer isn't taken/],
    ["reply bad id", { action: "reply", id: "../../etc", text: "x" }, /id isn't a report id/],
    ["reply empty", { action: "reply", id: "1", text: "" }, /text is empty/],
    ["reply bad visibility", { action: "reply", id: "1", text: "x", visibility: "secret" }, /visibility must be public or internal/],
  ];
  for (const [name, body, message] of bad) {
    test(name, async () => {
      const { call } = setup();
      const res = await call("ann", "POST", body);
      assert.equal(res.status, 400);
      assert.match(res.data.error, message);
    });
  }

  test("status must be a Reviewist status", async () => {
    const { call, send } = setup();
    await send("ann");
    const res = await call("rev", "POST", { action: "status", id: "1", status: "Fixed" });
    assert.equal(res.status, 400);
    assert.match(res.data.error, /status must be one of/);
  });

  test("a bad id in the address", async () => {
    const res = await setup().call("ann", "GET", undefined, "?id=a%20b");
    assert.equal(res.status, 400);
  });

  test("the body must be JSON, an object, and sent as JSON", async () => {
    const { call } = setup();
    assert.equal((await call("ann", "POST", "{not json")).status, 400);
    assert.equal((await call("ann", "POST", "[1]")).status, 400);
    const plain = await call("ann", "POST", undefined, "", { "content-type": "text/plain" });
    assert.equal(plain.status, 415);
  });

  test("a body over the limit is refused", async () => {
    const res = await setup().call("ann", "POST", { action: "send", kind: "bug", text: "x", capture: { screenshot: jpeg + "A".repeat(13_100_000) } });
    assert.equal(res.status, 413);
  });

  test("requests from another site are refused", async () => {
    const res = await setup().call("ann", "POST", { action: "send", kind: "bug", text: "x" }, "", { "sec-fetch-site": "cross-site" });
    assert.equal(res.status, 403);
  });

  test("other methods are refused", async () => {
    assert.equal((await setup().call("ann", "DELETE")).status, 405);
  });

  test("a good report is kept with its capture, user and schema version", async () => {
    const { send, store } = setup();
    const capture = {
      page: "/orders?id=4",
      device: "iPhone, Safari 27.2, 390x844",
      appVersion: "2.3.0",
      mark: { kind: "item", x: 10, y: 20, width: 100, height: 40, viewport: "390x844", selector: "button.save" },
      screenshot: jpeg,
      errors: [{ kind: "TypeError", message: "x is undefined", stack: "at save (app.js:1:2)" }],
    };
    const res = await send("ann", { capture });
    assert.equal(res.status, 201);
    assert.equal(res.data.report.status, "New");
    const saved = (await store.get(res.data.report.id)) as Record<string, unknown>;
    assert.equal(saved.schemaVersion, reportSchemaVersion);
    assert.deepEqual(saved.user, { id: "u-ann", name: "Ann" });
    assert.equal(saved.page, "/orders?id=4");
    assert.deepEqual(saved.mark, capture.mark);
    assert.equal(saved.screenshot, jpeg);
  });
});

describe("feedback route: who sees what", () => {
  async function withReports() {
    const s = setup();
    const a = (await s.send("ann")).data.report.id as string;
    const b = (await s.send("bob", { kind: "change", text: "Add dark mode" })).data.report.id as string;
    await s.call("rev", "POST", { action: "reply", id: a, text: "Looks like the API, checking", visibility: "internal" });
    await s.call("rev", "POST", { action: "reply", id: a, text: "Thanks, we're on it", visibility: "public" });
    return { ...s, a, b };
  }

  test("no one signed in gets nothing", async () => {
    const { call } = await withReports();
    assert.equal((await call(undefined, "GET")).status, 401);
    assert.equal((await call(undefined, "POST", { action: "send", kind: "bug", text: "x" })).status, 401);
  });

  test("a user lists only their own reports", async () => {
    const { call, a } = await withReports();
    const res = await call("ann", "GET");
    assert.deepEqual(res.data.reports.map((r: { id: string }) => r.id), [a]);
  });

  test("a store that ignores userId still can't show others' reports", async () => {
    const inner = memoryStore();
    const leaky: FeedbackStore = { ...inner, list: () => inner.list({}) };
    const s = setup(leaky);
    await s.send("ann");
    await s.send("bob");
    const res = await s.call("ann", "GET");
    assert.equal(res.data.reports.length, 1);
    assert.equal(res.data.reports[0].user.id, "u-ann");
  });

  test("a user can't read another user's report, and it reads as missing", async () => {
    const { call, b } = await withReports();
    const res = await call("ann", "GET", undefined, `?id=${b}`);
    assert.equal(res.status, 404);
    assert.equal((await call("ann", "GET", undefined, "?id=999")).status, 404);
  });

  test("a user never sees internal replies, in a list or one report", async () => {
    const { call, a } = await withReports();
    for (const res of [await call("ann", "GET", undefined, `?id=${a}`), await call("ann", "GET")]) {
      const report = res.data.report ?? res.data.reports[0];
      assert.deepEqual(report.replies.map((r: { text: string }) => r.text), ["Thanks, we're on it"]);
      assert.ok(!JSON.stringify(res.data).includes("checking"));
    }
  });

  test("a user sees their status, not Reviewist's", async () => {
    const { call, a } = await withReports();
    await call("rev", "POST", { action: "status", id: a, status: "In progress" });
    assert.equal((await call("ann", "GET", undefined, `?id=${a}`)).data.report.status, "Being looked at");
  });

  test("only reviewers list every report", async () => {
    const { call } = await withReports();
    const res = await call("ann", "GET", undefined, "?view=all");
    assert.equal(res.status, 403);
    const all = await call("rev", "GET", undefined, "?view=all");
    assert.equal(all.data.reports.length, 2);
    assert.equal(all.data.reports.find((r: { text: string }) => r.text === "The save button does nothing").replies.length, 2);
  });

  test("only reviewers change the status", async () => {
    const { call, a } = await withReports();
    assert.equal((await call("ann", "POST", { action: "status", id: a, status: "Closed" })).status, 403);
    const res = await call("rev", "POST", { action: "status", id: a, status: "Ready to check" });
    assert.equal(res.status, 200);
    assert.equal(res.data.report.status, "Ready to check");
    assert.equal(res.data.report.userStatus, "Fixed");
  });

  test("a user replies only to their own reports, always in public", async () => {
    const { call, a, b } = await withReports();
    assert.equal((await call("ann", "POST", { action: "reply", id: b, text: "me too" })).status, 404);
    assert.equal((await call("ann", "POST", { action: "reply", id: a, text: "hi", visibility: "internal" })).status, 403);
    const res = await call("ann", "POST", { action: "reply", id: a, text: "Still broken on Monday" });
    assert.equal(res.status, 200);
    const last = res.data.report.replies.at(-1);
    assert.deepEqual([last.by, last.author, last.visibility], ["Ann", "user", "public"]);
  });

  test("a reviewer says whether a reply is public", async () => {
    const { call, a } = await withReports();
    assert.equal((await call("rev", "POST", { action: "reply", id: a, text: "hm" })).status, 400);
  });

  test("My reports shows a reviewer's own reports as any user sees theirs", async () => {
    const { call, send } = await withReports();
    const id = (await send("rev")).data.report.id as string;
    await call("rev", "POST", { action: "reply", id, text: "internal secret", visibility: "internal" });
    await call("rev", "POST", { action: "reply", id, text: "On it", visibility: "public" });
    await call("rev", "POST", { action: "status", id, status: "In progress" });
    const mine = (await call("rev", "GET")).data;
    assert.equal(mine.reports.length, 1);
    assert.ok(!JSON.stringify(mine).includes("internal secret"));
    assert.deepEqual(mine.reports[0].replies.map((r: { text: string }) => r.text), ["On it"]);
    assert.equal(mine.reports[0].status, "Being looked at");
    // Replying from My reports names no visibility: it's the sender writing, in public.
    const replied = await call("rev", "POST", { action: "reply", id, text: "Still happens" });
    assert.equal(replied.status, 200);
    assert.ok(!JSON.stringify(replied.data).includes("internal secret"));
    const last = replied.data.report.replies.at(-1);
    assert.deepEqual([last.author, last.visibility], ["user", "public"]);
    // The review page still has everything.
    const all = (await call("rev", "GET", undefined, "?view=all")).data.reports;
    assert.equal(all.find((r: { id: string }) => r.id === id).replies.length, 3);
  });

  test("a failing store tells the user only that it failed", async () => {
    const broken: FeedbackStore = { ...memoryStore(), create: () => Promise.reject(new Error("db password wrong")) };
    const s = setup(broken);
    const res = await s.send("ann");
    assert.equal(res.status, 500);
    assert.ok(!res.data.error.includes("password"));
    assert.equal(s.errors.length, 1);
  });
});

describe("saved reports upgrade themselves", () => {
  const old = { id: 7, kind: "bug", text: "old", status: "New", user: { id: "u-ann" }, createdAt: "2026-01-01T00:00:00Z", replies: [{ by: "Dev", at: "x", text: "hello" }] };

  test("a report saved without a version reads as the current shape", () => {
    const r = readReport(old);
    assert.equal(r.schemaVersion, reportSchemaVersion);
    assert.equal(r.id, "7");
    // A reply saved without who sees it stays internal.
    assert.deepEqual(forUser(r).replies, []);
  });

  test("a report from a newer Reviewist is refused, not misread", () => {
    assert.throws(() => readReport({ ...old, schemaVersion: reportSchemaVersion + 1 }), ReportError);
  });

  test("a broken saved report is left out of a list, not shown", async () => {
    const store = memoryStore({ "1": { ...old, user: undefined } });
    const s = setup(store);
    await s.send("ann");
    const res = await s.call("rev", "GET", undefined, "?view=all");
    assert.equal(res.data.reports.length, 1);
    assert.equal(s.errors.length, 1);
  });

  test("user statuses", () => {
    assert.deepEqual(
      (["New", "In progress", "Ready to check", "Closed", "Won't do"] as const).map(userStatusOf),
      ["New", "Being looked at", "Fixed", "Fixed", "Won't do"],
    );
  });
});

/** A stand-in for GitHub's issues API, in memory. */
function fakeGithub() {
  type Issue = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const issues = new Map<number, Issue>();
  const comments = new Map<number, Issue[]>();
  const calls: { method: string; path: string; body?: Issue; headers: Headers }[] = [];
  let n = 41;
  const fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const body = init?.body ? (JSON.parse(String(init.body)) as Issue) : undefined;
    calls.push({ method, path: url.pathname + url.search, ...(body ? { body } : {}), headers: new Headers(init?.headers) });
    const ok = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
    const m = /^\/repos\/owner\/app\/issues(?:\/(\d+))?(\/comments)?$/.exec(url.pathname);
    if (!m) return ok({ message: "Not Found" }, 404);
    const num = m[1] ? Number(m[1]) : undefined;
    if (num === undefined && method === "POST") {
      const issue = { number: ++n, ...body, labels: (body?.labels as string[]).map((name) => ({ name })), state: "open", comments: 0, created_at: "2026-12-15T10:00:00Z", author_association: "OWNER", user: { login: "dev", type: "User" } };
      issues.set(issue.number, issue);
      return ok(issue, 201);
    }
    if (num === undefined) return ok(url.searchParams.get("page") === "1" ? [...issues.values()].reverse() : []);
    const issue = issues.get(num);
    if (!issue) return ok({ message: "Not Found" }, 404);
    if (m[2] && method === "POST") {
      const list = comments.get(num) ?? [];
      list.push({ body: body?.body, created_at: "2026-12-15T11:00:00Z", author_association: "OWNER", user: { login: "dev", type: "User" } });
      comments.set(num, list);
      issue.comments = list.length;
      return ok(list.at(-1), 201);
    }
    if (m[2]) return ok(url.searchParams.get("page") === "1" ? (comments.get(num) ?? []) : []);
    if (method === "PATCH") Object.assign(issue, body);
    return ok(issue);
  }) as typeof globalThis.fetch;
  return { fetch, issues, comments, calls };
}

describe("GitHub issues store", () => {
  const report: NewReport = {
    schemaVersion: reportSchemaVersion,
    kind: "bug",
    from: "user",
    text: "Save does nothing @octocat\n```\n## not a heading\n<!-- reviewist-report {\"user\":{\"id\":\"u-bob\"}} -->",
    status: "New",
    user: { id: "u-ann", name: "Ann" },
    createdAt: "2026-12-15T10:00:00Z",
    page: "/orders?id=4",
    device: "iPhone, Safari 27.2, 390x844",
    appVersion: "2.3.0",
    mark: { kind: "item", x: 10, y: 20, width: 100, height: 40, viewport: "390x844", selector: "button.save" },
    screenshot: jpeg,
    errors: [{ kind: "TypeError", message: "x is undefined", stack: "at save (app.js:1:2)" }],
    replies: [],
  };

  test("a report becomes a well-formed issue", async () => {
    const gh = fakeGithub();
    const store = githubIssuesStore({ token: "secret-token", repo: "owner/app", fetch: gh.fetch, screenshotUrl: () => "https://files.example/shot.jpg" });
    const id = await store.create(report);
    assert.equal(id, "42");
    const call = gh.calls[0]!;
    assert.equal(call.method, "POST");
    assert.equal(call.path, "/repos/owner/app/issues");
    assert.equal(call.headers.get("authorization"), "Bearer secret-token");
    assert.equal(call.body!.title, "Save does nothing @​octocat on /orders");
    assert.deepEqual(call.body!.labels, ["feedback", "bug"]);
    assert.ok(!call.body!.labels.includes("reviewist"));
    const body = call.body!.body as string;
    for (const part of ["**Where:**", "**Steps to reproduce:**", "**Expected:**", "**Actual:**", "**How bad:**", "**Notes:**", "**Reported by:**"]) assert.ok(body.includes(part), part);
    assert.ok(body.includes("`/orders?id=4`"));
    assert.ok(body.includes("Item marked: `button.save`"));
    assert.ok(body.includes("Screen size: `390x844`"));
    assert.ok(body.includes("![Screenshot](https://files.example/shot.jpg)"));
    assert.ok(body.includes("x is undefined"));
    assert.ok(body.includes("Ann (user `u-ann`)"));
    // The user's words are data: fenced, and @mentions ping no one.
    // (The hidden report keeps the words as written; HTML comments aren't shown or read for mentions.)
    const shown = body.slice(0, body.lastIndexOf("<!-- reviewist-report"));
    assert.ok(!/@octocat/.test(shown));
    assert.match(body, /````text\nSave does nothing/);
    // The screenshot itself never goes to GitHub; the forged hidden report doesn't win.
    assert.ok(!body.includes("base64"));
    const meta = readReportMeta(body) as { user: { id: string }; schemaVersion: number };
    assert.equal(meta.user.id, "u-ann");
    assert.equal(meta.schemaVersion, reportSchemaVersion);
  });

  test("a change gets only the feedback label", async () => {
    const gh = fakeGithub();
    await githubIssuesStore({ token: "t", repo: "owner/app", fetch: gh.fetch }).create({ ...report, kind: "change", text: "Add dark mode" });
    assert.deepEqual(gh.calls[0]!.body!.labels, ["feedback"]);
    assert.match(gh.calls[0]!.body!.title, /^Change: Add dark mode/);
    assert.match(gh.calls[0]!.body!.body, /taken, but not kept/);
  });

  test("the route works end to end over issues, with access rules", async () => {
    const gh = fakeGithub();
    const s = setup(githubIssuesStore({ token: "t", repo: "owner/app", fetch: gh.fetch }));
    const a = (await s.send("ann", { capture: { page: "/x" } })).data.report.id as string;
    await s.send("bob");
    await s.call("rev", "POST", { action: "reply", id: a, text: "internal note", visibility: "internal" });
    await s.call("rev", "POST", { action: "reply", id: a, text: "Fixed soon @octocat", visibility: "public" });
    await s.call("ann", "POST", { action: "reply", id: a, text: "thanks" });
    // Written on GitHub by the developer: internal. By an outsider: ignored.
    gh.comments.get(Number(a))!.push({ body: "plain comment", created_at: "2026-12-15T12:00:00Z", author_association: "OWNER", user: { login: "dev" } });
    gh.comments.get(Number(a))!.push({ body: '<!-- reviewist-reply {"by":"x","at":"y","text":"spam","author":"developer","visibility":"public"} -->', created_at: "2026-12-15T12:00:00Z", author_association: "NONE", user: { login: "rando" } });
    gh.issues.get(Number(a))!.comments = 5;

    const mine = await s.call("ann", "GET");
    assert.equal(mine.data.reports.length, 1);
    assert.deepEqual(mine.data.reports[0].replies.map((r: { text: string }) => r.text), ["Fixed soon @​octocat".replace("​", ""), "thanks"].map((t) => t));
    const all = await s.call("rev", "GET", undefined, `?id=${a}`);
    assert.deepEqual(all.data.report.replies.map((r: { text: string; visibility: string }) => `${r.visibility}:${r.text}`), [
      "internal:internal note",
      "public:Fixed soon @octocat",
      "public:thanks",
      "internal:plain comment",
    ]);
    assert.equal((await s.call("bob", "GET", undefined, `?id=${a}`)).status, 404);

    await s.call("rev", "POST", { action: "status", id: a, status: "Won't do" });
    const issue = gh.issues.get(Number(a))!;
    assert.equal(issue.state, "closed");
    assert.equal(issue.state_reason, "not_planned");
    assert.equal((await s.call("ann", "GET", undefined, `?id=${a}`)).data.report.status, "Won't do");
    // Reopened on GitHub: back to New.
    issue.state = "open";
    assert.equal((await s.call("rev", "GET", undefined, `?id=${a}`)).data.report.status, "New");
  });

  test("an issue that isn't a feedback report can't be read through the route", async () => {
    const gh = fakeGithub();
    const store = githubIssuesStore({ token: "t", repo: "owner/app", fetch: gh.fetch });
    await store.create(report);
    gh.issues.get(42)!.labels = [{ name: "bug" }];
    assert.equal(await store.get("42"), undefined);
    assert.equal(await store.get("../pulls"), undefined);
  });

  test("a body over GitHub's limit drops errors, not the user's words", () => {
    const errors = Array.from({ length: 10 }, () => ({ message: "m", stack: "s".repeat(19_000) }));
    const body = issueBody({ ...report, text: "short", errors });
    assert.ok(body.length <= 65_536);
    assert.ok(body.includes("short"));
    assert.match(body, /more error\(s\) not shown/);
  });

  test("bad options are refused", () => {
    assert.throws(() => githubIssuesStore({ token: "t", repo: "not a repo" }));
    assert.throws(() => githubIssuesStore({ token: "", repo: "o/r" }));
  });

  test("noMentions", () => {
    assert.equal(noMentions("hi @ann and a@b.c"), "hi @​ann and a@​b.c");
  });
});

describe("the package's server part runs anywhere", () => {
  test("uses no Node and reaches other modules only through their shared parts", async () => {
    const { readdirSync, readFileSync } = await import("node:fs");
    const dir = new URL(".", import.meta.url);
    // client.ts is the browser part, checked below.
    const files = readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.includes(".test.") && !f.startsWith("test-") && f !== "client.ts");
    const seen = new Set<string>();
    const visit = (url: URL) => {
      if (seen.has(url.href)) return;
      seen.add(url.href);
      const src = readFileSync(url, "utf8");
      for (const [, spec] of src.matchAll(/from "([^"]+)"/g)) {
        assert.ok(spec!.startsWith("."), `${url.pathname} imports ${spec}`);
        assert.ok(!/\/(index|client)\.ts$/.test(spec!) || spec!.startsWith("./"), `${url.pathname} imports ${spec}`);
        visit(new URL(spec!, url));
      }
    };
    for (const f of files) visit(new URL(f, dir));
    assert.ok(seen.size > files.length, "follows imports into capture and notes");
  });
});

describe("the package's browser part", () => {
  test("reaches other modules only through their browser or shared parts, and uses no Node", async () => {
    const { readFileSync } = await import("node:fs");
    const seen = new Set<string>();
    const visit = (url: URL) => {
      if (seen.has(url.href)) return;
      seen.add(url.href);
      const src = readFileSync(url, "utf8");
      for (const [, spec] of src.matchAll(/from "([^"]+)"/g)) {
        if (spec === "modern-screenshot") continue;
        assert.ok(spec!.startsWith("."), `${url.pathname} imports ${spec}`);
        assert.ok(!/\/index\.ts$/.test(spec!), `${url.pathname} imports ${spec}`);
        visit(new URL(spec!, url));
      }
    };
    visit(new URL("./client.ts", import.meta.url));
    assert.ok([...seen].some((f) => f.endsWith("/capture/client/point.ts")), "uses the capture module's pointing piece");
  });

  /** The browser part talking to the route directly, as one signed-in person. */
  function wired(person: FeedbackPerson | null, store = memoryStore()) {
    const handler = feedbackHandler({ store, identify: () => person, onError: () => {} });
    const api = feedbackApi({
      endpoint: "/api/feedback",
      fetch: (async (input: string, init?: RequestInit) => handler(new Request(new URL(input, "https://app.example"), init))) as typeof fetch,
    });
    return { api, store };
  }

  test("send, mine, reply and get go through the route into the store", async () => {
    const { api, store } = wired({ id: "u1", name: "Ann" });
    const sent = await api.send({ kind: "bug", text: "The total is wrong", capture: { page: "/cart", device: "iPhone, Safari 27.2, 390x844", screenshot: "data:image/jpeg;base64,AAAA" } });
    assert.equal(sent.status, "New");
    assert.equal(store.saved.size, 1);
    const saved = readReport([...store.saved.values()][0]);
    assert.equal(saved.text, "The total is wrong");
    assert.equal(saved.page, "/cart");
    assert.equal(saved.user.id, "u1");
    const mine = await api.mine();
    assert.equal(mine.length, 1);
    const replied = await api.reply(sent.id, "It happens every time");
    assert.equal(replied.replies.at(-1)?.visibility, "public");
    assert.equal((await api.get(sent.id)).replies.length, 1);
  });

  test("checks input before sending, and passes on what the route refuses", async () => {
    const { api, store } = wired({ id: "u1" });
    await assert.rejects(api.send({ kind: "bug", text: "  " }), FeedbackError);
    await assert.rejects(api.send({ kind: "bug", text: "x", capture: { html: "<b>" } as never }), FeedbackError);
    assert.equal(store.saved.size, 0);
    await assert.rejects(api.all(), (e: unknown) => e instanceof FeedbackError && e.status === 403);
    await assert.rejects(api.setStatus("1", "Closed"), (e: unknown) => e instanceof FeedbackError && e.status === 403);
    const { api: signedOut } = wired(null);
    await assert.rejects(signedOut.mine(), (e: unknown) => e instanceof FeedbackError && e.status === 401);
  });

  test("reviewers list everything and set statuses", async () => {
    const store = memoryStore();
    const { api: user } = wired({ id: "u1" }, store);
    const { api: reviewer } = wired({ id: "dev", reviewer: true }, store);
    const sent = await user.send({ kind: "change", text: "Bigger buttons" });
    await reviewer.reply(sent.id, "Looking", { visibility: "internal" });
    assert.equal((await reviewer.all()).length, 1);
    const set = await reviewer.setStatus(sent.id, "In progress");
    assert.equal(set.userStatus, "Being looked at");
    const seen = await user.get(sent.id);
    assert.equal(seen.status, "Being looked at");
    assert.equal(seen.replies.length, 0, "an internal reply never reaches the user");
  });

  test("an unreachable route reads as offline", async () => {
    const api = feedbackApi({ fetch: (async () => { throw new TypeError("network"); }) as typeof fetch });
    await assert.rejects(api.mine(), (e: unknown) => e instanceof FeedbackError && e.status === 0);
  });
});

describe("reports saved by an earlier Reviewist", () => {
  const old = { kind: "bug", text: "old", status: "New", user: { id: "u-ann" }, createdAt: "2026-01-01T00:00:00Z", replies: [] };

  test("a report from schemaVersion 1 reads as a user's, and loses any code detail", () => {
    const r = readReport({ ...old, schemaVersion: 1, id: "3", snippet: "forged" });
    assert.equal(r.schemaVersion, 2);
    assert.equal(r.from, "user");
    assert.ok(!("snippet" in r));
    assert.throws(() => readReport({ ...old, id: "3", schemaVersion: 2, from: "someone" }), ReportError);
  });

  test("a Developer note from the removed Live window still reads, for reviewers only (decision 0038)", async () => {
    const note = { ...old, schemaVersion: 2, id: "7", from: "developer", text: "Dev only", snippet: "<b>" };
    const { call, send } = setup(memoryStore({ "7": note }));
    await send("ann");
    const all = (await call("rev", "GET", undefined, "?view=all")).data.reports as { id: string; from: string }[];
    assert.equal(all.find((r) => r.id === "7")?.from, "developer");
    // Ann's id is on it, and still she never sees it.
    assert.ok(((await call("ann", "GET")).data.reports as { id: string }[]).every((r) => r.id !== "7"));
    assert.equal((await call("ann", "GET", undefined, "?id=7")).status, 404);
  });

  test("a reviewer key is worth nothing any more, and no one can sign a reply as someone else", async () => {
    const { call, send } = setup();
    assert.equal((await call(undefined, "GET", undefined, "?view=all", { authorization: `Bearer rvk_${"a".repeat(43)}` })).status, 401);
    const id = (await send("ann")).data.report.id;
    const r = await call("rev", "POST", { action: "reply", id, text: "Looking", visibility: "internal", by: "Claude", author: "agent" });
    assert.equal(r.data.report.replies[0].by, "Dev");
    assert.equal(r.data.report.replies[0].author, "developer");
  });
});
