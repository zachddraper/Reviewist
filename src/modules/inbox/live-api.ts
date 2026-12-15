/**
 * Reading and answering a live app's reports for the Live tab and `reviewist live` (v1.1 step 5).
 * Reviewist opens no database connection of its own: it calls the live app's feedback route with
 * the reviewer key, or, when reports go to GitHub issues, reads them with the key of the person
 * signed in to GitHub's command-line tool, through the package's own route code in memory.
 */
import crypto from "node:crypto";
import type { Database } from "../../core/db/index.ts";
import { type FeedbackApi, feedbackApi, FeedbackError, feedbackHandler, githubIssuesStore, type ReviewerReport } from "../feedback/index.ts";
import { GhError, ghToken } from "../github-issues/index.ts";
import { getSetting } from "../settings/index.ts";
import type { App } from "../setup/index.ts";
import { LiveError, type LiveSource, parseSource, readReviewerKey } from "./live-source.ts";
import type { LiveSummary, LiveView } from "./types.ts";

const timeoutMs = 20_000;

export type LiveReader = { source: LiveSource; api: FeedbackApi };

/** `fetch` that gives up after a while, so a live app that doesn't answer can't hang the panel. */
const fetchWithTimeout: typeof fetch = (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(timeoutMs), redirect: "error" });

/** For GitHub issues: one route in memory per app, with a key made for it, kept a few minutes. */
const githubRoutes = new Map<string, { at: number; reader: LiveReader }>();

/** The app's source, or undefined when `feedback.source` isn't set. Throws LiveError when it can't be read. */
export function liveSourceOf(db: Database, app: App): LiveSource | undefined {
  return parseSource(String(getSetting(db, "feedback.source", app.id) ?? ""));
}

/** How to read and answer the app's live reports. Throws LiveError with what to do when it can't. */
export async function liveReader(db: Database, app: App, source = liveSourceOf(db, app)): Promise<LiveReader> {
  if (!source) throw new LiveError(`${app.name} has no live app set. Run: reviewist live set <feedback route address> --app ${app.abbreviation}`);
  if (source.kind === "route") {
    const key = readReviewerKey(app.abbreviation);
    if (!key) throw new LiveError(`There's no reviewer key for ${app.name} on this PC. Run: reviewist live set ${source.url} --app ${app.abbreviation}`);
    return { source, api: feedbackApi({ endpoint: source.url, fetch: fetchWithTimeout, headers: { authorization: `Bearer ${key}` } }) };
  }
  const cacheKey = `${app.abbreviation}|${source.repo}`;
  const cached = githubRoutes.get(cacheKey);
  if (cached && Date.now() - cached.at < 5 * 60_000) return cached.reader;
  let token: string;
  try {
    token = await ghToken();
  } catch (err) {
    if (err instanceof GhError) throw new LiveError(err.message);
    throw err;
  }
  // The package's own route, in memory, with a key that lives only as long as this process.
  const key = `rvk_${crypto.randomBytes(32).toString("base64url")}`;
  const handle = feedbackHandler({ store: githubIssuesStore({ token, repo: source.repo }), reviewerKey: key, identify: () => null, onError: () => {} });
  const reader: LiveReader = {
    source,
    api: feedbackApi({ endpoint: "https://reviewist.invalid/api/feedback", headers: { authorization: `Bearer ${key}` }, fetch: (u, i) => handle(new Request(u as string, i)) }),
  };
  githubRoutes.set(cacheKey, { at: Date.now(), reader });
  return reader;
}

/** A route's refusal or a lost connection, said plainly. */
export function liveProblem(err: unknown): string {
  if (err instanceof LiveError) return err.message;
  if (err instanceof FeedbackError) {
    if (err.status === 0) return "The live app can't be reached. Check its address and your connection.";
    if (err.status === 401) return "The live app didn't take the reviewer key. Check REVIEWIST_REVIEWER_KEY there, or set the key again with reviewist live set.";
    if (err.status === 403) return "The live app said no: is reviewerKey passed to feedbackHandler?";
    if (err.status === 404) return err.message === "There's no such report." ? err.message : "The live app has no feedback route at that address.";
    return `The live app answered: ${err.message}`;
  }
  return "Reading the live app's reports failed.";
}

const firstLine = (text: string) => {
  const line = text.split(/\r?\n/).find((l) => l.trim() !== "")?.trim() ?? "";
  return line.length > 120 ? `${line.slice(0, 117)}…` : line;
};

const imageData = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;

/** A screenshot Reviewist can serve itself (a data address), or an https link the store gave. */
export function screenshotOf(r: ReviewerReport): { data?: { type: string; bytes: Buffer }; url?: string } {
  const s = r.screenshot;
  if (!s) return {};
  const m = imageData.exec(s);
  if (m) return { data: { type: `image/${m[1]}`, bytes: Buffer.from(s.slice(s.indexOf(",") + 1), "base64") } };
  try {
    const u = new URL(s);
    if (u.protocol === "https:" && !u.username && !u.password) return { url: u.toString() };
  } catch {
    // Neither: not shown.
  }
  return {};
}

export function liveSummary(r: ReviewerReport, asking: ReadonlySet<string>): LiveSummary {
  return {
    id: r.id,
    kind: r.kind,
    title: firstLine(r.text) || "(no text)",
    status: r.status,
    userStatus: r.userStatus,
    user: r.user.name ?? r.user.id,
    ...(r.page ? { page: r.page } : {}),
    ...(r.device ? { device: r.device } : {}),
    createdAt: r.createdAt,
    replies: r.replies.length,
    needsYou: asking.has(r.id) && r.status !== "Ready to check" && r.status !== "Closed",
  };
}

export function liveView(r: ReviewerReport, asking: ReadonlySet<string>): LiveView {
  const shot = screenshotOf(r);
  return {
    ...liveSummary(r, asking),
    text: r.text,
    ...(r.appVersion ? { appVersion: r.appVersion } : {}),
    ...(r.mark ? { mark: r.mark } : {}),
    screenshot: !!(shot.data || shot.url),
    ...(shot.url ? { screenshotUrl: shot.url } : {}),
    errors: (r.errors ?? []).map((e) => ({ message: [e.kind, e.message].filter(Boolean).join(": "), ...(e.location ? { where: e.location } : {}) })),
    replyList: r.replies.map(({ by, at, text, author, visibility }) => ({ by, at, text, author, visibility })),
  };
}
