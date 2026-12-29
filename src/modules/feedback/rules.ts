/**
 * The rules for users' reports, in one place: who sees what, who may do what, and what is
 * saved. The feedback route and the Claude connector (decision 0039) both go through these, so
 * no way in can have looser checks than another. Input is taken as it arrived and checked here.
 * A user gets only their own reports and only public replies; reviewers get everything.
 * Uses only web standards (no Node), so it also runs on edge runtimes.
 */
import { FeedbackInputError, parseId, parseReply, parseSend, parseStatus } from "./checks.ts";
import { forReviewer, forUser, type NewReport, type Report, type ReportReply, readReport, reportSchemaVersion, type ReviewerReport, type UserReport } from "./report.ts";
import type { FeedbackStore } from "./store.ts";

/** Who is asking, as the developer's own code knows them. */
export type FeedbackPerson = {
  id: string;
  /** Shown with their reports and replies. */
  name?: string;
  /** Sees and answers every user's reports. */
  reviewer?: boolean;
};

type Input = Record<string, unknown>;

export type ReportRules = {
  /** A new report, sent by this person. */
  send(person: FeedbackPerson, input: Input): Promise<UserReport | ReviewerReport>;
  /** The person's own reports as a user sees them (reviewers too), or with `all` every report, for reviewers only. Newest first. */
  list(person: FeedbackPerson, query?: { all?: boolean }): Promise<(UserReport | ReviewerReport)[]>;
  /** One report, if this person may see it. */
  read(person: FeedbackPerson, id: unknown): Promise<UserReport | ReviewerReport>;
  /** A reply the person wrote: `{ id, text, visibility? }`. */
  reply(person: FeedbackPerson, input: Input): Promise<UserReport | ReviewerReport>;
  /**
   * A reply an agent wrote for a reviewer: `{ id, text, visibility }`, saved as the author `agent`
   * and signed "Claude, for Rae". Only server code calls this. The feedback route never does, so
   * nothing a browser sends can sign a reply as an agent's.
   */
  replyAsAgent(person: FeedbackPerson, agent: string, input: Input): Promise<ReviewerReport>;
  /** A new status: `{ id, status }`. Reviewers only. */
  setStatus(person: FeedbackPerson, input: Input): Promise<ReviewerReport>;
};

/**
 * Checks what the developer's own code said about who is asking. `from` names that code in the
 * error. Undefined when it's no one.
 */
export function checkPerson(p: unknown, from: string): FeedbackPerson | undefined {
  if (p === null || p === undefined) return undefined;
  const v = p as Input;
  if (typeof p !== "object" || typeof v.id !== "string" || v.id === "" || v.id.length > 200) throw new Error(`${from} must return { id, name?, reviewer? } with an id of up to 200 characters, or null.`);
  return { id: v.id, ...(typeof v.name === "string" && v.name ? { name: v.name.slice(0, 200) } : {}), reviewer: v.reviewer === true };
}

export function reportRules(options: { store: FeedbackStore; onError: (error: unknown) => void }): ReportRules {
  const { store, onError } = options;
  const view = (person: FeedbackPerson, report: Report) => (person.reviewer ? forReviewer(report) : forUser(report));

  /** Reads what the store gave back; a report Reviewist can't read is left out of lists. */
  function readable(stored: unknown[]): Report[] {
    const out: Report[] = [];
    for (const s of stored) {
      try {
        out.push(readReport(s));
      } catch (e) {
        onError(e);
      }
    }
    return out;
  }

  /** The report, if this person may see it. Someone else's report reads as missing, so ids can't be probed. */
  async function reportFor(person: FeedbackPerson, id: string): Promise<Report> {
    const stored = await store.get(id);
    if (stored === undefined || stored === null) throw new FeedbackInputError("There's no such report.", 404);
    const report = readReport(stored);
    if (!person.reviewer && (report.from === "developer" || report.user.id !== person.id)) throw new FeedbackInputError("There's no such report.", 404);
    return report;
  }

  /** Saves a reply and gives the report with it added. */
  async function addReply(report: Report, reply: Omit<ReportReply, "at">): Promise<Report> {
    const { by, ...rest } = reply;
    const saved: ReportReply = { by, at: new Date().toISOString(), ...rest };
    await store.reply(report.id, saved);
    return { ...report, replies: [...report.replies, saved] };
  }

  return {
    async send(person, body) {
      const input = parseSend(body);
      const report: NewReport = {
        schemaVersion: reportSchemaVersion,
        kind: input.kind,
        from: "user",
        text: input.text,
        status: "New",
        user: { id: person.id, ...(person.name ? { name: person.name } : {}) },
        createdAt: new Date().toISOString(),
        ...input.capture,
        replies: [],
      };
      const id = String(await store.create(report));
      return view(person, { ...report, id });
    },

    async list(person, { all = false } = {}) {
      if (all && !person.reviewer) throw new FeedbackInputError("Only reviewers can see every report.", 403);
      const reports = readable(await store.list(all ? {} : { userId: person.id }))
        // A store that doesn't filter by user still can't show anyone else's reports.
        // A developer note is never a user's, whatever id the developer's `identify` gives.
        .filter((r) => all || (r.from === "user" && r.user.id === person.id))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      // Without `all` this is My reports: a reviewer who also reports sees theirs as its user does.
      return reports.map((r) => (all ? forReviewer(r) : forUser(r)));
    },

    async read(person, id) {
      return view(person, await reportFor(person, parseId(id)));
    },

    async reply(person, body) {
      const input = parseReply(body);
      if (!person.reviewer && input.visibility === "internal") throw new FeedbackInputError("Only reviewers can write internal replies.", 403);
      const report = await reportFor(person, input.id);
      // A reviewer who names a visibility replies as the developer, even on a report of their own.
      // Without one they're answering their own report from My reports, as its sender.
      const asDeveloper = !!person.reviewer && input.visibility !== undefined;
      if (person.reviewer && !asDeveloper && (report.from !== "user" || report.user.id !== person.id)) throw new FeedbackInputError("Say whether the reply is public or internal.");
      const updated = await addReply(report, {
        by: person.name ?? person.id,
        text: input.text,
        author: asDeveloper ? "developer" : "user",
        visibility: input.visibility ?? "public",
      });
      return asDeveloper ? forReviewer(updated) : forUser(updated);
    },

    async replyAsAgent(person, agent, body) {
      if (!person.reviewer) throw new FeedbackInputError("Only a reviewer's agent can reply.", 403);
      const input = parseReply(body);
      // Never guessed: a missing visibility must not end up in front of the user.
      if (input.visibility === undefined) throw new FeedbackInputError("Say whether the reply is public or internal.");
      const report = await reportFor(person, input.id);
      return forReviewer(await addReply(report, { by: `${agent}, for ${person.name ?? person.id}`, text: input.text, author: "agent", visibility: input.visibility }));
    },

    async setStatus(person, body) {
      if (!person.reviewer) throw new FeedbackInputError("Only reviewers can change a report's status.", 403);
      const input = parseStatus(body);
      const report = await reportFor(person, input.id);
      await store.setStatus(report.id, input.status);
      return forReviewer({ ...report, status: input.status });
    },
  };
}
