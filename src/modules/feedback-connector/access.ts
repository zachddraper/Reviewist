/**
 * Where the connector keeps Claude's sign-ins: one small table of the developer's own, or any
 * other place that can keep a value for a while. Only scrambled (hashed) copies of passes are
 * used as keys, so a leaked table can't be used to get in. Every value also carries its own
 * expiry, which is checked here, so a store that never clears old rows is still safe.
 */

/** The three functions the developer gives. Keys are up to 100 characters of plain ASCII; values are JSON text. */
export type AccessStore = {
  /** Keeps `value` under `key`, replacing what was there. It may be deleted after `expires`. */
  save(key: string, value: string, expires: Date): Promise<void>;
  /** What's under `key`, or undefined (or null) when there's nothing. */
  read(key: string): Promise<string | undefined | null>;
  /**
   * Deletes what's under `key` and gives it back, in one step (`delete … returning`): when two
   * requests take the same key at once, only one may get it. One-time codes rely on this.
   */
  take(key: string): Promise<string | undefined | null>;
};

/** What each kind of row holds. */
export type Rows = {
  /** The permission page as it was shown to one reviewer, waiting for their answer. */
  ask: { personId: string; client: string; clientName: string; redirect: string; state?: string; challenge: string; address: string };
  /** A one-time code, between Allow and Claude fetching its first pass. */
  code: Connection & { redirect: string; challenge: string };
  /** What Claude shows on every request. */
  pass: Connection;
  /** What Claude gets its next pass with. Each works once. */
  renewal: Connection;
  /** A code or renewal that was used, and when, to notice a second use. */
  used: { connection: string; at: number };
  /** There for as long as one connection may be used. */
  connection: { personId: string };
  /** There for as long as a reviewer's connections may be used. Disconnect Claude takes it away, which ends them all. */
  reviewer: { id: string };
  /** When a reviewer's Claude last got a pass, for showing whether it's connected. */
  seen: { at: number };
};

/** One press of Allow: who allowed which client, at which address. */
export type Connection = {
  /** The `connection` row's name. */
  connection: string;
  /** What the `reviewer` row held when Allow was pressed. */
  reviewer: string;
  personId: string;
  client: string;
  clientName: string;
  /** The connector's own address. A pass works only there. */
  address: string;
};

const encoder = new TextEncoder();

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** SHA-256, as base64url: how a pass is scrambled, and how a sign-in's proof is checked (PKCE S256). */
export async function scramble(text: string): Promise<string> {
  return base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text))));
}

/** 256 random bits behind a prefix that says what it is. */
export function secret(prefix: string): string {
  return prefix + base64url(crypto.getRandomValues(new Uint8Array(32)));
}

/** The developer's store, with each kind of row typed, its key scrambled and its expiry checked. */
export function accessRows(store: AccessStore, now: () => number) {
  const keyOf = async (kind: keyof Rows, name: string) => `${kind}:${await scramble(name)}`;

  function open<K extends keyof Rows>(raw: string | undefined | null): Rows[K] | undefined {
    if (raw === undefined || raw === null) return undefined;
    if (typeof raw !== "string") throw new Error("The connector's access store must give back the text it was given.");
    const { until, row } = JSON.parse(raw) as { until: number; row: Rows[K] };
    return typeof until === "number" && until > now() ? row : undefined;
  }

  return {
    async save<K extends keyof Rows>(kind: K, name: string, row: Rows[K], lifetime: number): Promise<void> {
      const until = now() + lifetime;
      await store.save(await keyOf(kind, name), JSON.stringify({ until, row }), new Date(until));
    },
    async read<K extends keyof Rows>(kind: K, name: string): Promise<Rows[K] | undefined> {
      return open<K>(await store.read(await keyOf(kind, name)));
    },
    async take<K extends keyof Rows>(kind: K, name: string): Promise<Rows[K] | undefined> {
      return open<K>(await store.take(await keyOf(kind, name)));
    },
  };
}

export type AccessRows = ReturnType<typeof accessRows>;
