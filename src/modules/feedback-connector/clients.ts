/**
 * Which app is asking for access, and where its answer may be sent. Claude names itself in one of
 * two ways: with a page it publishes (its id is that page's address), or by registering here.
 *
 * A registration is kept in the id it gets rather than in the access store. Anyone may register,
 * as the standard expects, so nothing a stranger sends is ever saved.
 */
import { isLocal } from "./address.ts";

export type Client = {
  id: string;
  /** What it calls itself. Shown as text, and never trusted: anyone can say they're Claude. */
  name: string;
  /** The site that published its page, which is sure to be who it is. Undefined when it registered itself. */
  site?: string;
  redirects: string[];
};

export class ClientError extends Error {}

const limits = { redirects: 10, address: 1_000, id: 4_000, page: 20_000, wait: 5_000 } as const;
const registered = "rvc_";

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** A name fit for the page: one line, no invisible or direction-changing characters. */
function nameFrom(v: unknown): string {
  const name = typeof v === "string" ? v.normalize("NFKC").replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").replace(/\s+/g, " ").trim().slice(0, 80) : "";
  return name || "An app with no name";
}

/** An address the answer may go to: https, or plain http on the person's own computer. */
function redirectFrom(v: unknown): string {
  if (typeof v !== "string" || v.length > limits.address) throw new ClientError("A return address isn't one we can use.");
  let u: URL;
  try {
    u = new URL(v);
  } catch {
    throw new ClientError("A return address isn't an address.");
  }
  const safe = u.protocol === "https:" || (u.protocol === "http:" && isLocal(u.hostname));
  // The host also goes into a security header, so it has to be a plain one.
  if (!safe || u.username || u.password || v.includes("#") || !/^[a-z0-9.-]+$/.test(u.hostname)) throw new ClientError("A return address must be https, or http on localhost.");
  return v;
}

function detailsFrom(v: Record<string, unknown>): { name: string; redirects: string[] } {
  const list = v.redirect_uris;
  if (!Array.isArray(list) || list.length === 0 || list.length > limits.redirects) throw new ClientError(`redirect_uris must list 1 to ${limits.redirects} addresses.`);
  return { name: nameFrom(v.client_name), redirects: list.map(redirectFrom) };
}

/** Registers a client: checks what it sent, and gives the id that holds it. */
export function register(body: unknown): Client {
  if (!isObject(body)) throw new ClientError("Send the client's details as an object.");
  const { name, redirects } = detailsFrom(body);
  const bytes = new TextEncoder().encode(JSON.stringify([name, ...redirects]));
  const id = registered + btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  if (id.length > limits.id) throw new ClientError("The client's details are too long.");
  return { id, name, redirects };
}

/** Reads a registration back from its id, with the same checks: nothing says it came from `register`. */
function registration(id: string): Client {
  try {
    const bytes = Uint8Array.from(atob(id.slice(registered.length).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const [name, ...redirects] = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)) as unknown[];
    return { id, ...detailsFrom({ client_name: name, redirect_uris: redirects }) };
  } catch {
    throw new ClientError("This app's registration isn't one of ours.");
  }
}

/**
 * The address of a client's published page, if our server may fetch it. A stranger can choose it,
 * so it must be an ordinary public https site: no IP address, port, sign-in or local name. A
 * public name that leads to a private machine is stopped by https itself, since that machine
 * can't prove it owns the name, and nothing is sent to it before it does.
 */
function pageAddress(id: string): URL {
  const u = new URL(id);
  const host = u.hostname;
  const publicName = /^([a-z0-9-]+\.)+[a-z][a-z0-9-]*$/.test(host) && !/\.(localhost|local|internal|intranet|lan|home|corp|private|test|arpa)$/.test(host);
  if (u.protocol !== "https:" || u.port || u.username || u.password || u.hash || u.pathname === "/" || u.href !== id || !publicName) throw new ClientError("This app's details aren't at an address we can read.");
  return u;
}

async function textUpTo(res: Response, max: number): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new ClientError("This app's details are too long.");
    }
    text += decoder.decode(value, { stream: true });
  }
}

/** Reads a client's published page. Redirects aren't followed, and what went wrong is never shown to the person. */
async function published(id: string, doFetch: typeof fetch): Promise<Client> {
  const url = pageAddress(id);
  const signal = AbortSignal.timeout(limits.wait);
  let page: unknown;
  try {
    const res = await doFetch(url.href, { headers: { accept: "application/json" }, redirect: "manual", signal });
    if (res.status !== 200) throw new ClientError("This app's details can't be read.");
    page = JSON.parse(await textUpTo(res, limits.page));
  } catch {
    throw new ClientError("This app's details can't be read.");
  }
  if (!isObject(page) || page.client_id !== id) throw new ClientError("This app's details belong to another app.");
  return { id, site: url.hostname, ...detailsFrom(page) };
}

/** The client with this id, however it named itself. */
export async function findClient(id: string, doFetch: typeof fetch): Promise<Client> {
  if (id.startsWith(registered) && id.length <= limits.id) return registration(id);
  if (id.startsWith("https://") && id.length <= limits.address && URL.canParse(id)) return published(id, doFetch);
  throw new ClientError("We don't know this app.");
}

/**
 * Whether the client may have its answer sent here: exactly an address it listed. On the person's
 * own computer the port may differ, because Claude Code picks a free one each time (RFC 8252).
 */
export function mayReturnTo(client: Client, redirect: string): boolean {
  if (client.redirects.includes(redirect)) return true;
  let asked: URL;
  try {
    asked = new URL(redirectFrom(redirect));
  } catch {
    return false;
  }
  if (!isLocal(asked.hostname) || asked.protocol !== "http:") return false;
  return client.redirects.some((r) => {
    const u = new URL(r);
    return u.protocol === "http:" && u.hostname === asked.hostname && u.pathname === asked.pathname && u.search === asked.search;
  });
}
