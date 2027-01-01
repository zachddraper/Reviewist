import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, test } from "node:test";
import type { FeedbackPerson } from "../feedback/index.ts";
import { scramble } from "./access.ts";
import { type Caller, connectorSignIn, type SignInOptions } from "./index.ts";
import { memoryAccess } from "./test-access.ts";

const address = "https://my-app.example/api/feedback/claude";
const claudeCode = "https://claude.ai/oauth/claude-code-client-metadata";
const back = "http://localhost:3118/callback";
const verifier = "v".repeat(43);

const page = (id = claudeCode, more: Record<string, unknown> = {}) => ({ client_id: id, client_name: "Claude Code", redirect_uris: ["http://localhost/callback", "http://127.0.0.1/callback"], ...more });

/** An app with the connector, its people, a clock that can be moved, and the calls Claude and a browser make. */
function app(more: Partial<SignInOptions> = {}, pages: Record<string, () => Response> = { [claudeCode]: () => Response.json(page()) }) {
  const people = new Map<string, FeedbackPerson>([
    ["rae", { id: "rae", name: "Rae", reviewer: true }],
    ["max", { id: "max", name: "Max", reviewer: true }],
    ["ann", { id: "ann", name: "Ann" }],
  ]);
  const access = memoryAccess();
  const errors: string[] = [];
  const fetched: string[] = [];
  let time = Date.parse("2027-01-01T00:00:00Z");
  const signIn = connectorSignIn(
    {
      access,
      identify: (r) => people.get(/who=(\w+)/.exec(r.headers.get("cookie") ?? "")?.[1] ?? ""),
      person: (id) => people.get(id),
      signIn: "/sign-in",
      onError: (e) => errors.push(String(e)),
      ...more,
    },
    {
      now: () => time,
      fetch: (async (url: string, init: RequestInit) => {
        fetched.push(url);
        assert.equal(init.redirect, "manual");
        const answer = pages[url];
        if (!answer) throw new TypeError("no such site");
        return answer();
      }) as typeof fetch,
    },
  );

  const call = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const r = await signIn.handle(new Request(url, init));
    assert.ok(r instanceof Response, "expected an answer, not a caller");
    return r;
  };
  const browser = (who?: string, headers: Record<string, string> = {}) => ({ ...(who ? { cookie: `who=${who}` } : {}), ...headers });
  const form = (values: Record<string, string>) => new URLSearchParams(values).toString();

  const authorizeUrl = async (over: Record<string, string | undefined> = {}) => {
    const q = { client_id: claudeCode, redirect_uri: back, response_type: "code", code_challenge: await scramble(verifier), code_challenge_method: "S256", state: "s1", scope: "reports", resource: address, ...over };
    return `${address}/authorize?${new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => e[1] !== undefined))}`;
  };
  const ask = async (who: string | undefined, over: Record<string, string | undefined> = {}) => call(await authorizeUrl(over), { headers: browser(who) });
  const ticketOf = (html: string) => /name="ticket" value="([^"]+)"/.exec(html)?.[1];
  const press = (who: string | undefined, ticket: string, answer = "allow", headers: Record<string, string> = { origin: "https://my-app.example", "sec-fetch-site": "same-origin" }) =>
    call(`${address}/authorize`, { method: "POST", headers: browser(who, { "content-type": "application/x-www-form-urlencoded", ...headers }), body: form({ ticket, answer }) });
  const token = async (values: Record<string, string>) => {
    const res = await call(`${address}/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: form({ client_id: claudeCode, resource: address, ...values }) });
    return { status: res.status, data: (await res.json()) as { access_token: string; refresh_token: string; expires_in: number; error?: string } };
  };
  const exchange = (code: string, over: Record<string, string> = {}) => token({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: back, ...over });
  const renew = (refresh_token: string, over: Record<string, string> = {}) => token({ grant_type: "refresh_token", refresh_token, ...over });
  const allow = async (who = "rae", over: Record<string, string | undefined> = {}) => {
    const ticket = ticketOf(await (await ask(who, over)).text());
    assert.ok(ticket, "the permission page has Allow on it");
    const res = await press(who, ticket);
    assert.equal(res.status, 303);
    return new URL(res.headers.get("location")!);
  };
  const connect = async (who = "rae") => (await exchange((await allow(who)).searchParams.get("code")!)).data;
  const use = (pass: string | undefined, url = address, headers: Record<string, string> = {}) => signIn.handle(new Request(url, { method: "POST", headers: { ...(pass ? { authorization: `Bearer ${pass}` } : {}), ...headers } }));
  const works = async (pass: string) => !((await use(pass)) instanceof Response);

  return { signIn, people, access, errors, fetched, call, browser, ask, authorizeUrl, ticketOf, press, token, exchange, renew, allow, connect, use, works, wait: (ms: number) => (time += ms) };
}

const minutes = 60_000;
const days = 24 * 60 * minutes;

describe("the whole sign-in, as Claude Code does it", () => {
  test("refused, pointed to the details, allowed by a reviewer, and let in as them", async () => {
    const a = app();
    const no = (await a.use(undefined)) as Response;
    assert.equal(no.status, 401);
    const pointer = /resource_metadata="([^"]+)"/.exec(no.headers.get("www-authenticate")!)![1]!;
    assert.equal(pointer, `${address}/.well-known/oauth-protected-resource`);

    const resource = (await (await a.call(pointer)).json()) as { resource: string; authorization_servers: string[] };
    assert.equal(resource.resource, address);
    assert.deepEqual(resource.authorization_servers, [address]);
    const details = (await (await a.call(`${address}/.well-known/openid-configuration`)).json()) as Record<string, unknown>;
    assert.equal(details.issuer, address);
    assert.deepEqual(details.code_challenge_methods_supported, ["S256"]);
    assert.deepEqual(details.token_endpoint_auth_methods_supported, ["none"]);
    assert.equal(details.client_id_metadata_document_supported, true);
    for (const field of ["jwks_uri", "subject_types_supported", "id_token_signing_alg_values_supported"]) assert.ok(details[field], `Claude Code needs ${field}`);
    assert.deepEqual(await (await a.call(details.jwks_uri as string)).json(), { keys: [] });

    const returned = await a.allow();
    assert.equal(returned.origin + returned.pathname, back);
    assert.equal(returned.searchParams.get("state"), "s1");
    assert.equal(returned.searchParams.get("iss"), address);
    const { status, data } = await a.exchange(returned.searchParams.get("code")!);
    assert.equal(status, 200);
    assert.equal(data.expires_in, 3600);
    const caller = (await a.use(data.access_token)) as Caller;
    assert.deepEqual(caller, { person: { id: "rae", name: "Rae", reviewer: true }, client: "Claude Code" });
    assert.deepEqual(a.errors, []);
  });

  test("the details are at the top of the site too, for an app that serves them there", async () => {
    const a = app();
    for (const name of ["oauth-protected-resource", "oauth-authorization-server", "openid-configuration"]) {
      const top = await (await a.call(`https://my-app.example/.well-known/${name}/api/feedback/claude`)).json();
      assert.deepEqual(top, await (await a.call(`${address}/.well-known/${name}`)).json());
    }
  });

  test("a client that registers itself gets in the same way, and nothing is saved for it", async () => {
    const a = app();
    const res = await a.call(`${address}/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "My hub", redirect_uris: ["https://hub.example/back"] }) });
    assert.equal(res.status, 201);
    const { client_id } = (await res.json()) as { client_id: string };
    assert.equal(a.access.rows.size, 0);
    const html = await (await a.ask("rae", { client_id, redirect_uri: "https://hub.example/back" })).text();
    assert.match(html, /calls itself My hub\. We can't check that/);
    assert.match(html, /The access goes to <strong>hub\.example<\/strong>/);
    const returned = await a.allow("rae", { client_id, redirect_uri: "https://hub.example/back" });
    const { data } = await a.exchange(returned.searchParams.get("code")!, { client_id, redirect_uri: "https://hub.example/back" });
    assert.ok(await a.works(data.access_token));
    assert.deepEqual(a.fetched, []);
  });

  test("a pass renews itself, and runs out 30 days after the last use", async () => {
    const a = app();
    let tokens = await a.connect();
    for (let i = 0; i < 3; i++) {
      a.wait(20 * days);
      assert.ok(!(await a.works(tokens.access_token)), "the old pass has expired");
      tokens = (await a.renew(tokens.refresh_token)).data;
      assert.ok(await a.works(tokens.access_token));
    }
    a.wait(31 * days);
    assert.equal((await a.renew(tokens.refresh_token)).data.error, "invalid_grant");
  });

  test("only scrambled copies are saved", async () => {
    const a = app();
    const code = (await a.allow()).searchParams.get("code")!;
    const { data } = await a.exchange(code);
    const saved = JSON.stringify([...a.access.rows]);
    for (const s of [code, data.access_token, data.refresh_token]) assert.ok(!saved.includes(s) && !saved.includes(s.slice(4)));
    assert.ok([...a.access.rows.keys()].every((k) => k.length <= 100 && /^[\w:-]+$/.test(k)));
  });
});

describe("what's refused", () => {
  test("a code used twice, which also ends what the first use got", async () => {
    const a = app();
    const code = (await a.allow()).searchParams.get("code")!;
    const { data } = await a.exchange(code);
    assert.ok(await a.works(data.access_token));
    const again = await a.exchange(code);
    assert.deepEqual([again.status, again.data.error], [400, "invalid_grant"]);
    assert.ok(!(await a.works(data.access_token)));
    assert.equal((await a.renew(data.refresh_token)).data.error, "invalid_grant");
  });

  test("a renewal used twice: soon after is only refused, later ends that connection and no other", async () => {
    const a = app();
    const first = await a.connect();
    const other = await a.connect();
    const second = (await a.renew(first.refresh_token)).data;
    a.wait(10_000);
    assert.equal((await a.renew(first.refresh_token)).data.error, "invalid_grant");
    assert.ok(await a.works(second.access_token), "Claude trying again doesn't cut it off");
    a.wait(5 * minutes);
    assert.equal((await a.renew(first.refresh_token)).data.error, "invalid_grant");
    assert.ok(!(await a.works(second.access_token)));
    assert.equal((await a.renew(second.refresh_token)).data.error, "invalid_grant");
    assert.ok(await a.works(other.access_token));
  });

  test("the same renewal sent twice at once works once, and a code at most once", async () => {
    const a = app();
    const { refresh_token } = await a.connect();
    assert.deepEqual((await Promise.all([a.renew(refresh_token), a.renew(refresh_token)])).map((r) => r.status).sort(), [200, 400]);
    const code = (await a.allow()).searchParams.get("code")!;
    // The second use ends the connection, so the first may find it gone.
    assert.ok((await Promise.all([a.exchange(code), a.exchange(code)])).filter((r) => r.status === 200).length <= 1);
  });

  test("a wrong return address", async () => {
    const a = app();
    for (const redirect_uri of ["https://evil.example/callback", "http://localhost:3118/other", "http://localhost.evil.example/callback", "http://localhost:3118/callback?x=1", "http://localhost@evil.example/callback", "http://localhost:3118/callback#x", "javascript:alert(1)", "//evil.example"]) {
      const res = await a.ask("rae", { redirect_uri });
      assert.equal(res.status, 400, redirect_uri);
      assert.equal(res.headers.get("location"), null);
      assert.equal(a.ticketOf(await res.text()), undefined);
    }
    const code = (await a.allow()).searchParams.get("code")!;
    assert.equal((await a.exchange(code, { redirect_uri: "http://localhost:9999/callback" })).data.error, "invalid_grant");
    // Only localhost ports may differ.
    const a2 = app({}, { [claudeCode]: () => Response.json(page(claudeCode, { redirect_uris: ["https://claude.ai/back"] })) });
    assert.equal((await a2.ask("rae", { redirect_uri: "https://claude.ai:8443/back" })).status, 400);
    assert.equal((await a2.ask("rae", { redirect_uri: "https://claude.ai/back" })).status, 200);
  });

  test("a missing or wrong proof", async () => {
    const a = app();
    for (const over of [{ code_challenge: undefined }, { code_challenge_method: undefined }, { code_challenge_method: "plain", code_challenge: verifier }, { code_challenge: "short" }]) assert.equal((await a.ask("rae", over)).status, 400);
    for (const code_verifier of ["", "w".repeat(43), "v".repeat(42), "v".repeat(129)]) {
      const code = (await a.allow()).searchParams.get("code")!;
      assert.equal((await a.exchange(code, { code_verifier })).data.error, "invalid_grant");
      assert.equal((await a.exchange(code)).data.error, "invalid_grant", "a code gets one try");
    }
  });

  test("an expired pass, code or permission page", async () => {
    const a = app();
    const { access_token } = await a.connect();
    a.wait(61 * minutes);
    const res = (await a.use(access_token)) as Response;
    assert.equal(res.status, 401);
    assert.match(res.headers.get("www-authenticate")!, /error="invalid_token"/);
    const code = (await a.allow()).searchParams.get("code")!;
    a.wait(6 * minutes);
    assert.equal((await a.exchange(code)).data.error, "invalid_grant");
    const ticket = a.ticketOf(await (await a.ask("rae")).text())!;
    a.wait(11 * minutes);
    assert.equal((await a.press("rae", ticket)).status, 400);
  });

  test("a pass, code or renewal for another app that shares the table", async () => {
    const a = app();
    const other = "https://staging.example/api/feedback/claude";
    const { access_token, refresh_token } = await a.connect();
    assert.equal(((await a.use(access_token, other)) as Response).status, 401);
    const there = (values: Record<string, string>) => a.call(`${other}/token`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: claudeCode, ...values }).toString() });
    assert.equal((await there({ grant_type: "refresh_token", refresh_token })).status, 400);
    const code = (await a.allow()).searchParams.get("code")!;
    assert.equal((await there({ grant_type: "authorization_code", code, code_verifier: verifier, redirect_uri: back })).status, 400);
    assert.equal((await a.ask("rae", { resource: other })).status, 400);
    assert.equal((await a.renew(refresh_token, { resource: other })).data.error, "invalid_target");
    assert.ok((await a.renew(refresh_token)).data.access_token, "being refused there didn't use it up");
  });

  test("another client's code or renewal", async () => {
    const a = app();
    const { refresh_token } = await a.connect();
    assert.equal((await a.renew(refresh_token, { client_id: "https://claude.ai/other" })).data.error, "invalid_grant");
    const code = (await a.allow()).searchParams.get("code")!;
    assert.equal((await a.exchange(code, { client_id: "https://claude.ai/other" })).data.error, "invalid_grant");
  });

  test("someone who isn't a reviewer, or isn't signed in", async () => {
    const a = app();
    for (const who of [undefined, "ann"]) {
      const html = await (await a.ask(who)).text();
      assert.equal(a.ticketOf(html), undefined);
      assert.match(html, /href="\/sign-in" target="_blank"/);
      // The way back to this same question, once they've signed in.
      const again = /href="([^"]+)">Continue</.exec(html)![1]!.replace(/&amp;/g, "&");
      assert.equal(again, await a.authorizeUrl());
    }
    assert.deepEqual(a.fetched, [], "a stranger can't make our server fetch anything");
    const ticket = a.ticketOf(await (await a.ask("rae")).text())!;
    assert.equal((await a.press("ann", ticket)).status, 400);
  });

  test("a reviewer whose rights were taken away, at once, and a renewal too", async () => {
    const a = app();
    const { access_token, refresh_token } = await a.connect();
    const code = (await a.allow()).searchParams.get("code")!;
    const ticket = a.ticketOf(await (await a.ask("rae")).text())!;
    a.people.set("rae", { id: "rae", name: "Rae" });
    assert.ok(!(await a.works(access_token)));
    assert.equal((await a.renew(refresh_token)).data.error, "invalid_grant");
    assert.equal((await a.exchange(code)).data.error, "invalid_grant");
    assert.equal((await a.press("rae", ticket)).status, 403);
    a.people.delete("rae");
    assert.ok(!(await a.works(access_token)));
  });

  test("the permission page pressed from another site, or with someone else's or a used page", async () => {
    const a = app();
    const fresh = async () => a.ticketOf(await (await a.ask("rae")).text())!;
    const from: Record<string, string>[] = [
      { origin: "https://evil.example", "sec-fetch-site": "cross-site" },
      { origin: "https://other.my-app.example", "sec-fetch-site": "same-site" },
      { origin: "https://evil.example" },
      { origin: "null" },
      {},
    ];
    for (const headers of from) assert.equal((await a.press("rae", await fresh(), "allow", headers)).status, 403, JSON.stringify(headers));
    assert.equal((await a.press("rae", await fresh(), "allow", { origin: "https://my-app.example" })).status, 303, "an older browser that sends only Origin");
    assert.equal((await a.press("max", await fresh())).status, 400);
    const ticket = await fresh();
    assert.equal((await a.press("rae", ticket)).status, 303);
    assert.equal((await a.press("rae", ticket)).status, 400);
    assert.equal((await a.press("rae", "made-up")).status, 400);
  });

  test("a value sent twice, a body that's too large or the wrong kind, and the wrong method", async () => {
    const a = app();
    assert.equal((await a.call(`${await a.authorizeUrl()}&client_id=x`, { headers: a.browser("rae") })).status, 400);
    const post = (body: string, type = "application/x-www-form-urlencoded") => a.call(`${address}/token`, { method: "POST", headers: { "content-type": type }, body });
    assert.equal((await post("grant_type=refresh_token&client_id=a&client_id=b")).status, 400);
    assert.equal((await post("x".repeat(20_001))).status, 413);
    assert.equal((await post("{}", "application/json")).status, 415);
    assert.equal((await post("grant_type=password&client_id=a")).status, 400);
    assert.equal((await a.call(`${address}/token`)).status, 405);
    assert.equal((await a.call(`${address}/register`)).status, 405);
  });
});

describe("which app is asking", () => {
  test("a published page is read only from a public https site, and must be that app's own", async () => {
    const bad = ["http://claude.ai/app", "https://localhost/app", "https://127.0.0.1/app", "https://10.0.0.1/app", "https://[::1]/app", "https://0x7f.1/app", "https://db.internal/app", "https://printer/app", "https://claude.ai:8443/app", "https://u:p@claude.ai/app", "https://claude.ai/", "https://claude.ai/a/../app", "https://claude.ai/app#x"];
    const a = app();
    for (const client_id of bad) assert.equal((await a.ask("rae", { client_id })).status, 400, client_id);
    assert.deepEqual(a.fetched, []);

    const at = "https://app.example/client.json";
    const pages: Record<string, () => Response> = {
      "someone else's id": () => Response.json(page(claudeCode)),
      "a redirect": () => new Response(null, { status: 302, headers: { location: "http://169.254.169.254/" } }),
      "not found": () => new Response("no", { status: 404 }),
      "not JSON": () => new Response("<html>"),
      "too long": () => Response.json(page(at, { more: "x".repeat(20_000) })),
      "no return address": () => Response.json(page(at, { redirect_uris: [] })),
      "a return address that isn't https": () => Response.json(page(at, { redirect_uris: ["http://localhost/callback", "http://evil.example/"] })),
    };
    for (const [what, answer] of Object.entries(pages)) {
      const b = app({}, { [at]: answer });
      const res = await b.ask("rae", { client_id: at });
      assert.equal(res.status, 400, what);
      assert.ok(!(await res.text()).includes("169.254"));
      assert.deepEqual(b.errors, [], what);
    }
  });

  test("a registration is checked the same way, also when the id was made up", async () => {
    const a = app();
    const reg = (body: unknown) => a.call(`${address}/register`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    for (const body of [null, [], {}, { redirect_uris: "https://x.example/" }, { redirect_uris: ["http://x.example/"] }, { redirect_uris: ["https://a;sandbox.example/"] }, { redirect_uris: Array(11).fill("https://x.example/") }, { redirect_uris: Array(10).fill(`https://x.example/${"a".repeat(900)}`) }]) assert.equal((await reg(body)).status, 400, JSON.stringify(body)?.slice(0, 80));
    const made = (v: unknown) => `rvc_${btoa(JSON.stringify(v)).replace(/=+$/, "")}`;
    for (const client_id of [made(["x", "http://evil.example/"]), made(["x"]), made({}), "rvc_!!!", "rvc_", "unknown"]) assert.equal((await a.ask("rae", { client_id, redirect_uri: "http://evil.example/" })).status, 400);
  });

  test("its name can't put markup, hidden characters or a second line on the page", async () => {
    const at = "https://app.example/client.json";
    const a = app({}, { [at]: () => Response.json(page(at, { client_name: `<img src=x onerror=alert(1)>\n\u202eedualC"` })) });
    const html = await (await a.ask("rae", { client_id: at })).text();
    assert.ok(!html.includes("<img") && !html.includes("\u202e"));
    assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;edualC&quot;/);
  });

  test("the page names who's asking and where the access goes, and can't be framed or run anything", async () => {
    const a = app();
    const res = await a.ask("rae");
    const html = await res.text();
    assert.match(html, /Let Claude Code read and answer your users' reports as Rae\?/);
    assert.match(html, /published by <strong>claude\.ai<\/strong>/);
    assert.match(html, /on <strong>this computer<\/strong> \(localhost\)/);
    assert.ok(!html.includes("<script"));
    const csp = res.headers.get("content-security-policy")!;
    assert.match(csp, /form-action 'self' http:\/\/localhost:3118;/);
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.equal(res.headers.get("x-frame-options"), "DENY");
  });

  test("Don't allow goes back without a code", async () => {
    const a = app();
    const res = await a.press("rae", a.ticketOf(await (await a.ask("rae")).text())!, "deny");
    const to = new URL(res.headers.get("location")!);
    assert.deepEqual([to.searchParams.get("error"), to.searchParams.get("code"), to.searchParams.get("state"), to.searchParams.get("iss")], ["access_denied", null, "s1", address]);
  });
});

describe("Disconnect Claude", () => {
  const connection = (a: ReturnType<typeof app>, who: string | undefined, body?: unknown, headers: Record<string, string> = { origin: "https://my-app.example", "sec-fetch-site": "same-origin" }) =>
    a.call(`${address}/connection`, body === undefined ? { headers: a.browser(who, headers) } : { method: "POST", headers: a.browser(who, { "content-type": "application/json", ...headers }), body: JSON.stringify(body) });

  test("ends all of that reviewer's connections, and only theirs", async () => {
    const a = app();
    assert.deepEqual(await (await connection(a, "rae")).json(), { connected: false });
    const [one, two, max] = [await a.connect("rae"), await a.connect("rae"), await a.connect("max")];
    const code = (await a.allow("rae")).searchParams.get("code")!;
    assert.deepEqual(await (await connection(a, "rae")).json(), { connected: true });
    assert.deepEqual(await (await connection(a, "rae", { action: "disconnect" })).json(), { connected: false });
    for (const t of [one, two]) {
      assert.ok(!(await a.works(t.access_token)));
      assert.equal((await a.renew(t.refresh_token)).data.error, "invalid_grant");
    }
    assert.equal((await a.exchange(code)).data.error, "invalid_grant", "a code that was on its way too");
    assert.ok(await a.works(max.access_token));
    assert.deepEqual(await (await connection(a, "rae")).json(), { connected: false });
    // Allowing again starts fresh; the old ones stay ended.
    const again = await a.connect("rae");
    assert.ok(await a.works(again.access_token));
    assert.ok(!(await a.works(one.access_token)));
  });

  test("not from another site, and not signed out", async () => {
    const a = app();
    const { access_token } = await a.connect();
    assert.equal((await connection(a, "rae", { action: "disconnect" }, { origin: "https://evil.example", "sec-fetch-site": "cross-site" })).status, 403);
    assert.equal((await connection(a, "rae", { action: "disconnect" }, {})).status, 403);
    assert.equal((await connection(a, undefined, { action: "disconnect" })).status, 401);
    assert.equal((await connection(a, "rae", { action: "delete" })).status, 400);
    assert.ok(await a.works(access_token));
  });
});

describe("the app's own address", () => {
  test("comes from the forwarded headers, then Host, not from request.url", async () => {
    const a = app();
    const at = async (headers: Record<string, string>) => ((await (await a.call("http://localhost:3000/api/feedback/claude/.well-known/oauth-protected-resource", { headers })).json()) as { resource: string }).resource;
    assert.equal(await at({ host: "0.0.0.0:3000", "x-forwarded-host": "my-app.example", "x-forwarded-proto": "https" }), address);
    assert.equal(await at({ "x-forwarded-host": "my-app.example, inner", "x-forwarded-proto": "https,http" }), address);
    assert.equal(await at({ host: "localhost:4000" }), "http://localhost:4000/api/feedback/claude");
    assert.deepEqual(a.errors, []);
  });

  test("the setting wins, and a mismatch or a lost https is reported once, on the server", async () => {
    const a = app({ address: `${address}/` });
    for (let i = 0; i < 2; i++) {
      const res = (await a.signIn.handle(new Request("http://inner:3000/api/feedback/claude", { method: "POST" }))) as Response;
      assert.match(res.headers.get("www-authenticate")!, /resource_metadata="https:\/\/my-app\.example\/api\/feedback\/claude\/\.well-known/);
    }
    assert.equal(a.errors.length, 1);
    assert.match(a.errors[0]!, /address is set to https:\/\/my-app\.example.*came to http:\/\/inner:3000/);
    const b = app();
    await b.call("http://my-app.example/api/feedback/claude/.well-known/openid-configuration");
    assert.match(b.errors[0]!, /isn't https/);
  });

  test("a wrong setup is refused when the app starts", () => {
    assert.throws(() => app({ address: "my-app.example" }), /full public address/);
    for (const signIn of ["sign-in", "//evil.example", "javascript:alert(1)", "/\\evil.example"]) assert.throws(() => app({ signIn }), /signIn must be a path/);
  });
});

describe("when the developer's code fails", () => {
  test("Claude and the person are told only that it failed, and a renewal isn't lost", async () => {
    const a = app();
    const { access_token, refresh_token } = await a.connect();
    const { read } = a.access;
    a.access.read = async () => { throw new Error("database password wrong"); };
    for (const res of [(await a.use(access_token)) as Response, await a.ask("rae").then((r) => r)]) assert.ok(!(await res.text()).includes("password"));
    assert.equal(((await a.use(access_token)) as Response).status, 500);
    assert.equal((await a.renew(refresh_token)).status, 500);
    assert.ok(a.errors.length > 0);
    a.access.read = read;
    assert.ok((await a.renew(refresh_token)).data.access_token);
  });

  test("identify and person that disagree are named", async () => {
    const a = app({ person: () => null });
    assert.equal((await a.ask("rae")).status, 500);
    assert.match(a.errors[0]!, /Both must know the same people/);
    const b = app({ person: () => ({ id: "max", reviewer: true }) });
    assert.equal((await b.ask("rae")).status, 500);
    assert.match(b.errors[0]!, /another id/);
  });
});

test("imports no Node, and reaches other modules only through their public files", () => {
  const dir = import.meta.dirname;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith(".ts") && !f.includes("test"))) {
    const text = fs.readFileSync(path.join(dir, file), "utf8");
    for (const [, from] of text.matchAll(/from "([^"]+)"/g)) assert.ok(/^\.\/[\w-]+\.ts$/.test(from!) || from === "../feedback/index.ts", `${file} imports ${from}`);
  }
});
