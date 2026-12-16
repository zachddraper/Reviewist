// The feedback route for the Report button: reports from this example's users, kept in memory
// until the dev server stops. A real app keeps them in its own store or in GitHub issues.
import { cookies } from "next/headers";
import { feedbackHandler, type FeedbackStore } from "reviewist/feedback/server";

type Saved = { id: string; user: { id: string }; replies: unknown[]; status: string };

// Kept on globalThis so a live reload doesn't empty it.
const saved: Map<string, Saved> = ((globalThis as { exampleReports?: Map<string, Saved> }).exampleReports ??= new Map());
const copy = <T,>(v: T): T => structuredClone(v);

const store: FeedbackStore = {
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

const handler = feedbackHandler({
  store,
  // The pretend sign-in's name, or a guest. Made-up people only.
  identify: async () => {
    const name = (await cookies()).get("example-session")?.value;
    return name ? { id: `user:${name}`, name } : { id: "guest", name: "Guest" };
  },
  // For the Live tab: `reviewist live key`, then start the example with this set.
  ...(process.env.REVIEWIST_REVIEWER_KEY ? { reviewerKey: process.env.REVIEWIST_REVIEWER_KEY } : {}),
});

export const GET = handler;
export const POST = handler;
