/**
 * Claude's sign-in: the standard one for connectors (OAuth 2.1 with PKCE, MCP 2026-07-28), on top
 * of the app's own. The app's `identify` says who is at the permission page, and its `person` is
 * asked again on every request, so losing the reviewer's rights ends Claude's access at once.
 *
 * Under the connector's own route:
 * GET  /.well-known/…            where to sign in (also answered at the top of the site)
 * POST /register                 a client that has no published page
 * GET  /authorize                the permission page
 * POST /authorize                Allow or Don't allow, from that page only
 * POST /token                    a code, or a renewal, for the next pass
 * GET  /connection               whether the signed-in person has Claude connected
 * POST /connection {action: "disconnect"}   ends all of that person's connections
 * Anything else needs a pass.
 */
import { checkPerson, type FeedbackPerson } from "../feedback/index.ts";
import { type AccessStore, accessRows, type Connection, scramble, secret } from "./access.ts";
import { addressFrom, isLocal, partOf, plainAddress } from "./address.ts";
import { ClientError, findClient, mayReturnTo, register } from "./clients.ts";
import { allowPage, problemPage, signInPage } from "./page.ts";

type Found = FeedbackPerson | null | undefined;

export type SignInOptions = {
  /** The developer's code: who sent this request, from the app's own sign-in. The same function the feedback route gets. */
  identify: (request: Request) => Found | Promise<Found>;
  /** The developer's code: the person with this id as they are now, or null when there's none. Asked on every request Claude makes. */
  person: (id: string) => Found | Promise<Found>;
  /** Where Claude's sign-ins are kept. */
  access: AccessStore;
  /** The app's sign-in page, such as "/sign-in". Opens in a new tab from the permission page. */
  signIn: string;
  /**
   * The connector's full public address, such as "https://my-app.example/api/feedback/claude".
   * Needed only behind a proxy that doesn't pass on the address people use.
   */
  address?: string;
  /**
   * Whether Claude may reply to users, asking first. On by default. Turned off, there is no such
   * action at all, and Claude leaves drafts as internal notes.
   */
  replyToUsers?: boolean;
  /** Called when the store, `identify` or `person` fails, or the address looks wrong. Claude is told only that it failed. */
  onError?: (error: unknown) => void;
};

/** A request with a good pass: who allowed it, as the app knows them now, and which client sent it. */
export type Caller = { person: FeedbackPerson; client: string };

const minute = 60_000;
const day = 24 * 60 * minute;
export const lifetimes = {
  /** How long the permission page waits for an answer. */
  ask: 10 * minute,
  code: 5 * minute,
  pass: 60 * minute,
  /** Without use. Each renewal starts it again. */
  renewal: 30 * day,
  /** A connection's and a reviewer's own rows are written once, so ending one can't be undone by a renewal that was under way. */
  standing: 3650 * day,
  /** A renewal sent again this soon is Claude retrying, not someone else using a copy. */
  retry: minute,
} as const;

const scope = "reports";
const maxBody = 20_000;

/** An error the standard has a name for, for Claude. */
class SignInError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });

const notAllowed = (allow: string) => json({ error: "invalid_request", error_description: `Use ${allow}.` }, 405, { allow });

async function bodyText(request: Request, type: string): Promise<string> {
  const sent = (request.headers.get("content-type") ?? "").split(";")[0]!.trim().toLowerCase();
  if (sent !== type) throw new SignInError("invalid_request", `Send ${type}.`, 415);
  if (Number(request.headers.get("content-length") ?? "0") > maxBody) throw new SignInError("invalid_request", "The request is too large.", 413);
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > maxBody) {
      await reader.cancel();
      throw new SignInError("invalid_request", "The request is too large.", 413);
    }
    text += decoder.decode(value, { stream: true });
  }
}

async function bodyJson(request: Request): Promise<unknown> {
  const text = await bodyText(request, "application/json");
  try {
    return JSON.parse(text);
  } catch {
    throw new SignInError("invalid_request", "The body isn't valid JSON.");
  }
}

/** One value by name. The standard refuses a name sent twice, so two readers can't see different ones. */
function one(values: URLSearchParams, name: string): string | undefined {
  const all = values.getAll(name);
  if (all.length > 1) throw new SignInError("invalid_request", `${name} was sent more than once.`);
  return all[0] || undefined;
}

/** Whether a browser sent this from one of the app's own pages. A request that doesn't say where it's from isn't taken. */
function fromOwnPage(request: Request, address: string): boolean {
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") return false;
  const origin = request.headers.get("origin");
  return origin === null ? site === "same-origin" : origin === new URL(address).origin;
}

/**
 * The sign-in around a connector. `handle` answers the sign-in's own paths and refuses a request
 * without a good pass; for one that has it, it gives back who is calling.
 */
export function connectorSignIn(options: SignInOptions, inside: { now?: () => number; fetch?: typeof fetch } = {}) {
  const now = inside.now ?? Date.now;
  const doFetch = inside.fetch ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));
  const onError = options.onError ?? ((e: unknown) => console.error("[reviewist connector]", e));
  const rows = accessRows(options.access, now);

  const fixed = options.address === undefined ? undefined : plainAddress(options.address);
  if (options.address !== undefined && !fixed) throw new Error(`address must be the connector's full public address, not "${options.address}".`);
  if (typeof options.signIn !== "string" || !/^(\/(?![/\\])|https?:\/\/)/.test(options.signIn)) throw new Error(`signIn must be a path in your app, such as "/sign-in", or a full address.`);

  let warned = false;
  function addressOf(request: Request, route: string): string {
    const seen = addressFrom(request, route);
    const address = fixed ?? seen;
    // Claude can't be told: with a wrong address it gives up before it asks us anything.
    if (!warned && seen !== address) {
      warned = true;
      onError(new Error(`The connector's address is set to ${address}, but a request came to ${seen}. If Claude can't connect, check the address setting.`));
    } else if (!warned && address.startsWith("http:") && !isLocal(new URL(address).hostname)) {
      warned = true;
      onError(new Error(`The connector was asked for at ${address}, which isn't https. If a proxy handles https for your app, set address to the connector's full https address.`));
    }
    return address;
  }

  /** The person with this id, if they're a reviewer now. */
  async function reviewerNow(id: string): Promise<FeedbackPerson | undefined> {
    const person = checkPerson(await options.person(id), "person");
    if (person && person.id !== id) throw new Error(`person was asked for "${id}" and gave someone with another id.`);
    return person?.reviewer ? person : undefined;
  }

  /** The connection's reviewer, unless it was ended or they may not review any more. */
  async function reviewerOf(c: Connection): Promise<FeedbackPerson | undefined> {
    const [connection, reviewer] = await Promise.all([rows.read("connection", c.connection), rows.read("reviewer", c.personId)]);
    if (connection?.personId !== c.personId || reviewer?.id !== c.reviewer) return undefined;
    return reviewerNow(c.personId);
  }

  const details = (address: string) => ({
    issuer: address,
    authorization_endpoint: `${address}/authorize`,
    token_endpoint: `${address}/token`,
    registration_endpoint: `${address}/register`,
    scopes_supported: [scope],
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    // Claude Code rejects the details without these three. Nothing here uses them: no id tokens are given out.
    jwks_uri: `${address}/keys`,
    subject_types_supported: ["public"],
    id_token_signing_alg_values_supported: ["RS256"],
  });

  /** What the permission page was asked for, checked. Throws rather than redirects, so a made-up link leads nowhere. */
  function readAsk(query: URLSearchParams, address: string) {
    const client = one(query, "client_id");
    const redirect = one(query, "redirect_uri");
    const challenge = one(query, "code_challenge");
    const state = one(query, "state");
    const resource = one(query, "resource");
    if (!client || !redirect) throw new SignInError("invalid_request", "The link doesn't say which app is asking, or where to return.");
    if (one(query, "response_type") !== "code") throw new SignInError("unsupported_response_type", "The link asks for a kind of access we don't give.");
    if (one(query, "code_challenge_method") !== "S256" || !challenge || !/^[A-Za-z0-9_-]{43}$/.test(challenge)) throw new SignInError("invalid_request", "The link is missing its proof (PKCE S256).");
    if (state !== undefined && state.length > 2_000) throw new SignInError("invalid_request", "The link is too long.");
    if (resource !== undefined && plainAddress(resource) !== address) throw new SignInError("invalid_target", "The link is for another connector.");
    return { client, redirect, challenge, ...(state === undefined ? {} : { state }) };
  }

  async function showPermissionPage(request: Request, address: string): Promise<Response> {
    const url = new URL(request.url);
    const ask = readAsk(url.searchParams, address);
    const person = checkPerson(await options.identify(request), "identify");
    const name = person && (person.name ?? person.id);
    // Before the client is looked up: only a reviewer can make our server fetch a client's page.
    if (!person?.reviewer) return signInPage({ address, signIn: options.signIn, back: `${address}/authorize${url.search}`, ...(name === undefined ? {} : { signedInAs: name }) });
    if (!(await reviewerNow(person.id))) throw new Error(`identify says "${person.id}" is a reviewer, but person doesn't. Both must know the same people by the same ids.`);

    const client = await findClient(ask.client, doFetch);
    if (!mayReturnTo(client, ask.redirect)) throw new ClientError("This app asked us to send its access to an address it hasn't listed.");
    const ticket = secret("");
    await rows.save("ask", ticket, { ...ask, personId: person.id, clientName: client.name, address }, lifetimes.ask);
    return allowPage({
      address,
      ticket,
      client: client.name,
      ...(client.site ? { site: client.site } : {}),
      person: name!,
      returnsTo: ask.redirect,
      local: isLocal(new URL(ask.redirect).hostname),
      replyToUsers: options.replyToUsers ?? true,
    });
  }

  async function answerPermissionPage(request: Request, address: string): Promise<Response> {
    // Another site can't press Allow: the browser says where the press came from, and the ticket
    // was given only to this person, on this page, for exactly what it showed them.
    if (!fromOwnPage(request, address)) return problemPage(address, "The answer didn't come from this page.", 403);
    const form = new URLSearchParams(await bodyText(request, "application/x-www-form-urlencoded"));
    const answer = one(form, "answer");
    const person = checkPerson(await options.identify(request), "identify");
    const ask = await rows.take("ask", one(form, "ticket") ?? "");
    if (!ask || ask.address !== address || !person || person.id !== ask.personId) return problemPage(address, "This page waited too long, or you've signed in as someone else since.");

    const back = new URL(ask.redirect);
    if (ask.state !== undefined) back.searchParams.set("state", ask.state);
    back.searchParams.set("iss", address);
    if (answer === "allow") {
      if (!person.reviewer || !(await reviewerNow(person.id))) return problemPage(address, "Only a reviewer can allow this.", 403);
      // Written once and read back, so two presses at the same moment end up with the same row.
      if (!(await rows.read("reviewer", person.id))) await rows.save("reviewer", person.id, { id: secret("") }, lifetimes.standing);
      const reviewer = await rows.read("reviewer", person.id);
      if (!reviewer) throw new Error("The connector's access store didn't keep what it was given.");
      const connection = secret("");
      await rows.save("connection", connection, { personId: person.id }, lifetimes.standing);
      const code = secret("rvo_");
      await rows.save("code", code, { connection, reviewer: reviewer.id, personId: person.id, client: ask.client, clientName: ask.clientName, address, redirect: ask.redirect, challenge: ask.challenge }, lifetimes.code);
      back.searchParams.set("code", code);
    } else {
      back.searchParams.set("error", "access_denied");
    }
    return new Response(null, { status: 303, headers: { location: back.href, "cache-control": "no-store", "referrer-policy": "no-referrer" } });
  }

  /** A new pass, and the renewal that gets the next one. */
  async function givePass(c: Connection): Promise<Response> {
    const pass = secret("rvp_");
    const renewal = secret("rvr_");
    await Promise.all([
      rows.save("pass", pass, c, lifetimes.pass),
      rows.save("renewal", renewal, c, lifetimes.renewal),
      rows.save("seen", c.personId, { at: now() }, lifetimes.renewal),
    ]);
    return json({ access_token: pass, token_type: "Bearer", expires_in: lifetimes.pass / 1000, refresh_token: renewal, scope });
  }

  /**
   * Something that works once was sent again. Two holders means one of them may have copied it,
   * so the whole connection ends, unless it's so soon that Claude is only trying again.
   */
  async function usedAgain(token: string, retry: number): Promise<never> {
    const used = await rows.read("used", token);
    if (used && now() - used.at >= retry) await rows.take("connection", used.connection);
    throw new SignInError("invalid_grant", "This was already used, or has expired. Connect again.");
  }

  const markUsed = (token: string, c: Connection) => rows.save("used", token, { connection: c.connection, at: now() }, lifetimes.renewal);

  const only = (c: Connection): Connection => ({ connection: c.connection, reviewer: c.reviewer, personId: c.personId, client: c.client, clientName: c.clientName, address: c.address });

  async function token(request: Request, address: string): Promise<Response> {
    const form = new URLSearchParams(await bodyText(request, "application/x-www-form-urlencoded"));
    const client = one(form, "client_id");
    const resource = one(form, "resource");
    if (!client) throw new SignInError("invalid_client", "client_id is missing.", 401);
    if (resource !== undefined && plainAddress(resource) !== address) throw new SignInError("invalid_target", "This access is for another connector.");
    const refused = new SignInError("invalid_grant", "This access isn't valid any more. Connect again.");

    switch (one(form, "grant_type")) {
      case "authorization_code": {
        const code = one(form, "code") ?? "";
        const verifier = one(form, "code_verifier") ?? "";
        // Taken before it's checked, so a code gets one try, right or wrong.
        const c = await rows.take("code", code);
        if (!c) return usedAgain(code, 0);
        await markUsed(code, c);
        if (c.client !== client || c.address !== address || c.redirect !== one(form, "redirect_uri")) throw refused;
        if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier) || (await scramble(verifier)) !== c.challenge) throw new SignInError("invalid_grant", "The proof doesn't match.");
        if (!(await reviewerOf(c))) throw refused;
        return givePass(only(c));
      }
      case "refresh_token": {
        const renewal = one(form, "refresh_token") ?? "";
        // Looked at first, so a failing database doesn't cost Claude its renewal.
        const c = await rows.read("renewal", renewal);
        if (!c) return usedAgain(renewal, lifetimes.retry);
        if (c.client !== client || c.address !== address || !(await reviewerOf(c))) throw refused;
        // Of two requests at once, only one gets it.
        if (!(await rows.take("renewal", renewal))) throw refused;
        await markUsed(renewal, c);
        return givePass(only(c));
      }
      default:
        throw new SignInError("unsupported_grant_type", "grant_type must be authorization_code or refresh_token.");
    }
  }

  /** For the review page: whether Claude is connected, and Disconnect Claude. Each person can only see and end their own. */
  async function connection(request: Request, address: string): Promise<Response> {
    if (request.headers.get("sec-fetch-site") === "cross-site") return json({ error: "Requests from other sites aren't taken." }, 403);
    const person = checkPerson(await options.identify(request), "identify");
    if (!person) return json({ error: "Sign in first." }, 401);
    if (request.method === "GET") {
      const [reviewer, seen] = await Promise.all([rows.read("reviewer", person.id), rows.read("seen", person.id)]);
      return json({ connected: !!reviewer && !!seen, replyToUsers: options.replyToUsers ?? true });
    }
    if (!fromOwnPage(request, address)) return json({ error: "Requests from other sites aren't taken." }, 403);
    const body = await bodyJson(request);
    if ((body as { action?: unknown } | null)?.action !== "disconnect") return json({ error: "action must be disconnect." }, 400);
    await rows.take("reviewer", person.id);
    await rows.take("seen", person.id);
    return json({ connected: false });
  }

  async function caller(request: Request, address: string): Promise<Response | Caller> {
    const sent = /^Bearer +([A-Za-z0-9._~+/=-]+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
    const pass = sent ? await rows.read("pass", sent) : undefined;
    const person = pass && pass.address === address ? await reviewerOf(pass) : undefined;
    if (pass && person) return { person, client: pass.clientName };
    const challenge = [`Bearer resource_metadata="${address}/.well-known/oauth-protected-resource"`, `scope="${scope}"`, ...(sent ? ['error="invalid_token"'] : [])].join(", ");
    return json({ error: sent ? "invalid_token" : "unauthorized", error_description: "Connect Claude to this app first." }, 401, { "www-authenticate": challenge });
  }

  async function route(request: Request): Promise<Response | Caller> {
    const { route: path, part } = partOf(new URL(request.url).pathname);
    const address = addressOf(request, path);
    const { method } = request;
    switch (part) {
      case "/.well-known/oauth-protected-resource":
        return method === "GET" ? json({ resource: address, authorization_servers: [address], scopes_supported: [scope], bearer_methods_supported: ["header"] }) : notAllowed("GET");
      case "/.well-known/oauth-authorization-server":
      case "/.well-known/openid-configuration":
        return method === "GET" ? json(details(address)) : notAllowed("GET");
      case "/keys":
        return method === "GET" ? json({ keys: [] }) : notAllowed("GET");
      case "/register": {
        if (method !== "POST") return notAllowed("POST");
        const client = register(await bodyJson(request));
        return json({ client_id: client.id, client_name: client.name, redirect_uris: client.redirects, grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none" }, 201);
      }
      case "/token":
        return method === "POST" ? token(request, address) : notAllowed("POST");
      case "/authorize":
        if (method !== "GET" && method !== "POST") return notAllowed("GET, POST");
        try {
          return await (method === "GET" ? showPermissionPage(request, address) : answerPermissionPage(request, address));
        } catch (e) {
          // A person is looking at this one, so it's a page.
          if (e instanceof SignInError || e instanceof ClientError) return problemPage(address, e.message);
          onError(e);
          return problemPage(address, "Something went wrong in this app.", 500);
        }
      case "/connection":
        return method === "GET" || method === "POST" ? connection(request, address) : notAllowed("GET, POST");
      default:
        return caller(request, address);
    }
  }

  return {
    async handle(request: Request): Promise<Response | Caller> {
      try {
        return await route(request);
      } catch (e) {
        if (e instanceof SignInError) return json({ error: e.code, error_description: e.message }, e.status);
        if (e instanceof ClientError) return json({ error: "invalid_client_metadata", error_description: e.message }, 400);
        onError(e);
        return json({ error: "server_error", error_description: "Something went wrong in this app." }, 500);
      }
    },
  };
}
