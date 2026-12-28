import type { FeedbackStore } from "reviewist/feedback/server";

type Saved = { id: string; user: { id: string }; replies: unknown[]; status: string };

// The app's own store for reports. This example keeps them in memory until the dev server stops;
// a real app uses its database, or githubIssuesStore from reviewist/feedback/server.
// Kept on globalThis so a live reload doesn't empty it.
const saved: Map<string, Saved> = ((globalThis as { exampleReports?: Map<string, Saved> }).exampleReports ??= new Map());
const copy = <T,>(v: T): T => structuredClone(v);

export const store: FeedbackStore = {
  async create(report) {
    const id = String(saved.size + 1);
    saved.set(id, copy({ ...report, id } as unknown as Saved));
    return id;
  },
  async list(query) {
    return [...saved.values()].filter((r) => query.userId === undefined || r.user.id === query.userId).map(copy) as never;
  },
  async get(id) {
    const r = saved.get(id);
    return (r ? copy(r) : undefined) as never;
  },
  async reply(id, reply) {
    saved.get(id)?.replies.push(copy(reply));
  },
  async setStatus(id, status) {
    const r = saved.get(id);
    if (r) r.status = status;
  },
};
