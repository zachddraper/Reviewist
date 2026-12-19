/**
 * `githubIssuesStore`: keeps reports as issues in a GitHub repository, through GitHub's REST API
 * with the developer's key on their server. Issues get the `feedback` label; replies are
 * comments. Only issues and comments written by the key (or anyone with write access) count,
 * so text an outsider posts on a public repository never reaches a user's inbox.
 * A developer note (decision 0036) never gets the agent's label, and on a public repository
 * it keeps no code detail: no code location, snippet or marked HTML.
 * Uses only `fetch` (no Node), so it runs on edge runtimes too.
 */
import type { NoteStatus } from "../notes/shared.ts";
import { commentBody, issueBody, issueLabels, issueTitle, readReplyMeta, readReportMeta, withStatus } from "./issue.ts";
import { developerDetailKeys, type NewReport, type ReportReply, reportSchemaVersion } from "./report.ts";
import type { FeedbackStore, StoredReport } from "./store.ts";

export type GithubIssuesStoreOptions = {
  /** A GitHub key that can read and write the repository's issues. Keep it on the server. */
  token: string;
  /** "owner/name". */
  repo: string;
  /**
   * Keeps the screenshot somewhere of the developer's own and returns its https address, for the
   * issue. Without it the screenshot isn't kept: GitHub's API can't take pictures.
   */
  screenshotUrl?: (report: NewReport) => Promise<string | undefined> | string | undefined;
  /** For tests: a stand-in for `fetch`. */
  fetch?: typeof fetch;
};

type Issue = {
  number: number;
  body?: string | null;
  state: "open" | "closed";
  state_reason?: string | null;
  comments: number;
  created_at: string;
  author_association?: string;
  user?: { login?: string; type?: string } | null;
  labels?: (string | { name?: string })[];
  pull_request?: unknown;
};

type Comment = { body?: string | null; created_at: string; author_association?: string; user?: { login?: string; type?: string } | null };

const trusted = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);

/** Written by someone with write access, or by an app installed on the repository. */
const byTeam = (x: { author_association?: string; user?: { type?: string } | null }) => trusted.has(x.author_association ?? "") || x.user?.type === "Bot";

const label = "feedback";
const maxPages = 10;

export function githubIssuesStore(options: GithubIssuesStoreOptions): FeedbackStore {
  const { token, repo } = options;
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error(`repo must look like owner/name, not "${repo}".`);
  if (!token) throw new Error("githubIssuesStore needs a token.");
  const doFetch = options.fetch ?? fetch;
  const base = `https://api.github.com/repos/${repo}`;

  async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<{ status: number; data: T }> {
    const res = await doFetch(`${base}${path}`, {
      method: init.method ?? "GET",
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${token}`,
        "x-github-api-version": "2022-11-28",
        "user-agent": "reviewist-feedback",
        ...(init.body ? { "content-type": "application/json" } : {}),
      },
      ...(init.body ? { body: JSON.stringify(init.body) } : {}),
    });
    if (res.status === 404 && (init.method ?? "GET") === "GET") return { status: 404, data: undefined as T };
    if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${init.method ?? "GET"} ${path}.`);
    return { status: res.status, data: (await res.json()) as T };
  }

  let isPublic: Promise<boolean> | undefined;
  /** Whether anyone can read the repository. Anything unclear counts as public, the safe side. */
  function repoIsPublic(): Promise<boolean> {
    isPublic ??= doFetch(base, { headers: { accept: "application/vnd.github+json", authorization: `Bearer ${token}`, "x-github-api-version": "2022-11-28", "user-agent": "reviewist-feedback" } })
      .then(async (res) => (res.ok ? ((await res.json()) as { private?: unknown }).private !== true : true))
      .catch(() => true)
      .then((pub) => {
        // Ask again next time when GitHub couldn't say, so a slip doesn't stick.
        if (pub) isPublic = undefined;
        return pub;
      });
    return isPublic;
  }

  /** The report as it may be kept here: no code detail on a public repository. */
  async function keepable(report: NewReport): Promise<NewReport> {
    if (!developerDetailKeys.some((k) => report[k] !== undefined)) return report;
    if (report.from === "developer" && !(await repoIsPublic())) return report;
    const out = { ...report };
    for (const k of developerDetailKeys) delete out[k];
    return out;
  }

  const isReportIssue = (i: Issue) =>
    !i.pull_request && byTeam(i) && (i.labels ?? []).some((l) => (typeof l === "string" ? l : l.name) === label);

  /** The status: the issue's own state wins when someone closed or reopened it on GitHub. */
  function statusOf(issue: Issue, saved: unknown): unknown {
    const done = saved === "Closed" || saved === "Won't do";
    if (issue.state === "closed" && !done) return issue.state_reason === "not_planned" ? "Won't do" : "Closed";
    if (issue.state === "open" && done) return "New";
    return saved;
  }

  async function repliesOf(issue: Issue): Promise<ReportReply[]> {
    if (!issue.comments) return [];
    const out: ReportReply[] = [];
    for (let page = 1; page <= maxPages; page++) {
      const { data } = await api<Comment[]>(`/issues/${issue.number}/comments?per_page=100&page=${page}`);
      for (const c of data ?? []) {
        if (!byTeam(c)) continue;
        const meta = readReplyMeta(c.body);
        if (typeof meta === "object" && meta !== null) out.push({ ...(meta as ReportReply), at: (meta as ReportReply).at ?? c.created_at });
        // Written straight on GitHub: the developer's, and internal.
        else out.push({ by: c.user?.login ?? "GitHub", at: c.created_at, text: c.body ?? "", author: "developer", visibility: "internal" });
      }
      if (!data || data.length < 100) break;
    }
    return out;
  }

  /** The report kept in an issue, or undefined when the issue isn't one. */
  async function toReport(issue: Issue, withReplies: boolean): Promise<StoredReport | undefined> {
    if (!isReportIssue(issue)) return undefined;
    const meta = readReportMeta(issue.body);
    if (typeof meta !== "object" || meta === null) return undefined;
    const m = meta as Record<string, unknown>;
    return { ...m, id: String(issue.number), status: statusOf(issue, m.status), replies: withReplies ? await repliesOf(issue) : [] };
  }

  return {
    async create(given) {
      const report = await keepable(given);
      const url = options.screenshotUrl && report.screenshot ? await options.screenshotUrl(report) : undefined;
      const { data } = await api<Issue>("/issues", {
        method: "POST",
        body: { title: issueTitle(report), body: issueBody({ ...report, schemaVersion: reportSchemaVersion }, url), labels: issueLabels(report) },
      });
      return String(data.number);
    },

    async list(query) {
      const out: StoredReport[] = [];
      for (let page = 1; page <= maxPages; page++) {
        const { data } = await api<Issue[]>(`/issues?labels=${label}&state=all&sort=created&direction=desc&per_page=100&page=${page}`);
        for (const issue of data ?? []) {
          if (!isReportIssue(issue)) continue;
          const meta = readReportMeta(issue.body) as { user?: { id?: unknown } } | undefined;
          if (query.userId !== undefined && meta?.user?.id !== query.userId) continue;
          const r = await toReport(issue, true);
          if (r) out.push(r);
        }
        if (!data || data.length < 100) break;
      }
      return out;
    },

    async get(id) {
      if (!/^\d{1,12}$/.test(id)) return undefined;
      const { data } = await api<Issue | undefined>(`/issues/${id}`);
      return data ? toReport(data, true) : undefined;
    },

    async reply(id, reply) {
      await api(`/issues/${id}/comments`, { method: "POST", body: { body: commentBody(reply) } });
    },

    async setStatus(id, status: NoteStatus) {
      const { data } = await api<Issue | undefined>(`/issues/${id}`);
      if (!data || !isReportIssue(data)) throw new Error(`Issue ${id} isn't a feedback report.`);
      const closed = status === "Closed" || status === "Won't do";
      await api(`/issues/${id}`, {
        method: "PATCH",
        body: {
          body: withStatus(data.body ?? "", status),
          state: closed ? "closed" : "open",
          ...(closed ? { state_reason: status === "Won't do" ? "not_planned" : "completed" } : {}),
        },
      });
    },
  };
}
