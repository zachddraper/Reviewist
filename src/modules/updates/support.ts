/**
 * "Request support" for a framework Reviewist has no profile for: looks for an issue that
 * already asks, else makes GitHub's new issue page, filled in and tagged "add support". It holds
 * only the framework, its version and what notes miss. Nothing is posted: the person submits
 * it on GitHub, and only then needs an account.
 */
import { issueSearchUrl, newIssuePage, repository } from "./source.ts";

export const supportLabel = "add support";

export type SupportRequest = {
  framework: string;
  version?: string;
  /** What notes can't include without a profile for it. */
  missing: readonly string[];
};

export type SupportAnswer =
  /** An issue already asks for it: add to that one. */
  | { existing: string; title: string }
  /** No issue yet: GitHub's filled-in page. `problem` says why the search couldn't run. */
  | { newIssue: string; problem?: string };

const clean = (text: string, max: number) => text.replace(/[\r\n\t]+/g, " ").trim().slice(0, max);

export function supportTitle(r: SupportRequest): string {
  return `Add support for ${clean(r.framework, 60)}`;
}

export function supportBody(r: SupportRequest): string {
  return [
    `Framework: ${clean(r.framework, 60)}`,
    `Version: ${r.version ? clean(r.version, 40) : "unknown"}`,
    "",
    "Notes miss:",
    ...r.missing.map((m) => `- ${clean(m, 120)}`),
  ].join("\n");
}

export function supportIssueUrl(r: SupportRequest): string {
  const q = new URLSearchParams({ labels: supportLabel, title: supportTitle(r), body: supportBody(r) });
  return `${newIssuePage}?${q.toString()}`;
}

type SearchAnswer = { items?: { title?: unknown; html_url?: unknown; pull_request?: unknown }[] };

/** Looks for an issue tagged "add support" that names the framework in its title. */
export async function requestSupport(r: SupportRequest): Promise<SupportAnswer> {
  const name = clean(r.framework, 60).replace(/"/g, "");
  const query = `repo:${repository} is:issue label:"${supportLabel}" "${name}" in:title`;
  try {
    const res = await fetch(issueSearchUrl(query), {
      headers: { accept: "application/vnd.github+json", "user-agent": "reviewist" },
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}.`);
    const found = ((await res.json()) as SearchAnswer).items?.find(
      (i) => !i.pull_request && typeof i.html_url === "string" && /^https:\/\/github\.com\//.test(i.html_url) && typeof i.title === "string",
    );
    if (found) return { existing: found.html_url as string, title: found.title as string };
    return { newIssue: supportIssueUrl(r) };
  } catch (err) {
    return { newIssue: supportIssueUrl(r), problem: `Couldn't look for an existing request: ${(err as Error).message}` };
  }
}
