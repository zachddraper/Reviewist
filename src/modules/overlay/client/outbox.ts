/**
 * Notes waiting to be sent, kept on the device so none is lost when the PC can't be reached.
 * Uses IndexedDB, which also works on plain http addresses such as a Tailscale one.
 */
/** `to: "live"`: a note marked in Live, sent to the live app (decision 0036); else a Dev note. */
export type Outgoing = { clientId: string; body: unknown; savedAt: number; to?: "live" };

const dbName = "reviewist";
const storeName = "outbox";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(dbName, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(storeName, { keyPath: "clientId" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Falls back to memory when the browser keeps no storage, such as some private windows. */
const memory = new Map<string, Outgoing>();
let db: Promise<IDBDatabase | undefined> | undefined;
const getDb = () => (db ??= open().catch(() => undefined));

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return getDb().then(
    (d) =>
      new Promise<T | undefined>((resolve, reject) => {
        if (!d) return resolve(undefined);
        const req = fn(d.transaction(storeName, mode).objectStore(storeName));
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      }),
  );
}

export async function keep(item: Outgoing): Promise<void> {
  memory.set(item.clientId, item);
  await run("readwrite", (s) => s.put(item)).catch(() => undefined);
}

export async function drop(clientId: string): Promise<void> {
  memory.delete(clientId);
  await run("readwrite", (s) => s.delete(clientId)).catch(() => undefined);
}

export async function waiting(): Promise<Outgoing[]> {
  const stored = ((await run("readonly", (s) => s.getAll()).catch(() => undefined)) ?? []) as Outgoing[];
  const all = new Map(stored.map((i) => [i.clientId, i]));
  for (const [id, item] of memory) if (!all.has(id)) all.set(id, item);
  return [...all.values()].sort((a, b) => a.savedAt - b.savedAt);
}

/** An ID for a note made on this device. crypto.randomUUID needs https, so it isn't used. */
export function newClientId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12));
  return `${Date.now().toString(36)}-${[...bytes].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}
