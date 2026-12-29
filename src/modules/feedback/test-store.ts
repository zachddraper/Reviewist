/** A store in memory, for tests and trying the package. Keeps reports as JSON, like a database would. */
import type { FeedbackStore } from "./store.ts";

export function memoryStore(seed: Record<string, unknown> = {}): FeedbackStore & { saved: Map<string, unknown> } {
  const saved = new Map<string, unknown>(Object.entries(seed));
  let next = saved.size + 1;
  const copy = (v: unknown) => JSON.parse(JSON.stringify(v)) as unknown;
  return {
    saved,
    async create(report) {
      const id = String(next++);
      saved.set(id, copy({ ...report, id }));
      return id;
    },
    async list(query) {
      return [...saved.values()].filter((r) => query.userId === undefined || (r as { user?: { id?: string } }).user?.id === query.userId).map(copy);
    },
    async get(id) {
      return saved.has(id) ? copy(saved.get(id)) : undefined;
    },
    async reply(id, reply) {
      const r = saved.get(id) as { replies: unknown[] };
      r.replies.push(copy(reply));
    },
    async setStatus(id, status) {
      (saved.get(id) as { status: string }).status = status;
    },
  };
}
