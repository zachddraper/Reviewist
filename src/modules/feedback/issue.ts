/**
 * A report as a GitHub issue, in the `save-bug` skill's layout (where, steps, expected, actual,
 * how bad, notes, reported by), and a reply as a comment. The user's words go in as data:
 * inside a code fence, with @mentions broken so they ping no one. The report itself rides along
 * in a hidden comment, so the store can read it back exactly.
 */
import type { NoteStatus } from "../notes/shared.ts";
import { type NewReport, type ReportReply, reportSchemaVersion } from "./report.ts";

/** GitHub's longest issue or comment body, in characters. */
export const maxGithubBody = 65_536;

const reportMarker = "reviewist-report";
const replyMarker = "reviewist-reply";

function fence(text: string, language = "text"): string {
  const longest = Math.max(2, ...Array.from(text.matchAll(/`+/g), (m) => m[0].length));
  const f = "`".repeat(longest + 1);
  return `${f}${language}\n${text.replace(/\r\n?/g, "\n").replace(/\n+$/, "")}\n${f}`;
}

/** Breaks @mentions so a user's words never notify anyone on GitHub. */
export function noMentions(text: string): string {
  return text.replace(/@(?=[A-Za-z0-9])/g, "@\u200b");
}

/** Inline code that can't be broken out of. */
const code = (s: string) => `\`${s.replace(/[`\r\n]/g, " ")}\``;

/** JSON in an HTML comment: `<`, `>` only appear inside its strings, so escape them there. */
function hidden(marker: string, value: unknown): string {
  return `<!-- ${marker} ${JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e")} -->`;
}

function lastMatch(body: string, marker: string): RegExpExecArray | undefined {
  const re = new RegExp(`<!-- ${marker} (\\{[^\\n]*?\\}) -->`, "g");
  let last: RegExpExecArray | undefined;
  for (let m = re.exec(body); m; m = re.exec(body)) last = m;
  return last;
}

/** The hidden value with that marker in a body, if any. */
export function readHidden(body: string | null | undefined, marker: string): unknown {
  // The last one is Reviewist's: it always comes after the user's words, which could hold a fake.
  const m = lastMatch(body ?? "", marker);
  if (!m) return undefined;
  try {
    return JSON.parse(m[1] as string);
  } catch {
    return undefined;
  }
}

export const readReportMeta = (body: string | null | undefined) => readHidden(body, reportMarker);
export const readReplyMeta = (body: string | null | undefined) => readHidden(body, replyMarker);

/** Short, plain, what and where: the user's first line and the page. */
export function issueTitle(report: Pick<NewReport, "kind" | "text" | "page">): string {
  const first = noMentions(report.text.trim().split("\n")[0]?.replace(/\s+/g, " ") ?? "");
  const what = first.length > 80 ? `${first.slice(0, 79)}…` : first;
  const path = report.page?.split(/[?#]/)[0];
  return `${report.kind === "change" ? "Change: " : ""}${what || "(no text)"}${path ? ` on ${path}` : ""}`.slice(0, 200);
}

/** The label the GitHub agent workflow starts on. A report never gets it (decision 0036). */
export const agentLabel = "reviewist";

/**
 * Issue labels: `feedback`, and `bug` for bugs. Never the label that starts the agent, so neither
 * a user's report nor a developer note starts an agent run by itself.
 */
export function issueLabels(report: Pick<NewReport, "kind">): string[] {
  return (report.kind === "bug" ? ["feedback", "bug"] : ["feedback"]).filter((l) => l !== agentLabel);
}

/**
 * The issue body. `screenshotUrl` is where the developer's own storage keeps the screenshot;
 * GitHub's API can't take a picture.
 */
export function issueBody(report: NewReport, screenshotUrl?: string): string {
  // What to leave out, in order, when the body is over GitHub's limit: errors, then the marked
  // HTML, then the snippet. Never the words.
  const build = (errorsShown: number, detail: { html: boolean; snippet: boolean } = { html: true, snippet: true }) => {
    const words = fence(noMentions(report.text));
    const where = [
      report.page && code(report.page),
      report.appVersion && `version ${code(report.appVersion)}`,
      report.device && noMentions(report.device.replace(/[\r\n]/g, " ")),
    ].filter(Boolean);
    const lines = [
      `**Where:** ${where.length ? where.join(", ") : "not given"}`,
      "**Steps to reproduce:**",
      report.page ? `1. Open ${code(report.page)}.\n2. See the user's words below.` : "1. See the user's words below.",
      report.kind === "bug" ? "**Expected:** not given" : "**Expected:** what the user asks for:",
      ...(report.kind === "bug" ? [] : [words]),
      report.kind === "bug" ? "**Actual:** in the user's words:" : "**Actual:** how the app works now",
      ...(report.kind === "bug" ? [words] : []),
      "**How bad:** not set",
    ];
    const notes: string[] = [];
    if (report.mark) {
      const m = report.mark;
      notes.push(`- Item marked: ${m.selector ? code(m.selector) : `a box at ${Math.round(m.x)},${Math.round(m.y)}, ${Math.round(m.width)}x${Math.round(m.height)}`}`);
      notes.push(`- Screen size: ${code(m.viewport)}`);
    }
    if (screenshotUrl && /^https:\/\//.test(screenshotUrl)) notes.push(`- Screenshot:\n\n  ![Screenshot](${encodeURI(screenshotUrl)})`);
    else if (report.screenshot) notes.push("- Screenshot: taken, but not kept (this store has nowhere to keep pictures)");
    const errors = report.errors ?? [];
    for (const e of errors.slice(0, errorsShown)) {
      notes.push(`- Error the page threw:\n\n${fence(noMentions([e.kind ? `${e.kind}: ${e.message}` : e.message, e.location, e.stack].filter(Boolean).join("\n")))}`);
    }
    if (errors.length > errorsShown) notes.push(`- ${errors.length - errorsShown} more error(s) not shown here, to fit GitHub's limit`);
    if (report.codeLocation) notes.push(`- Code location:\n\n${fence(report.codeLocation)}`);
    if (report.snippet && detail.snippet) notes.push(`- Snippet:\n\n${fence(report.snippet, report.snippetLanguage ?? "text")}`);
    if (report.html && detail.html) notes.push(`- Marked HTML:\n\n${fence(report.html, "html")}`);
    if ((report.snippet && !detail.snippet) || (report.html && !detail.html)) notes.push("- Some code detail left out, to fit GitHub's limit");
    lines.push(`**Notes:**${notes.length ? `\n${notes.join("\n")}` : " none"}`);
    if (report.from === "developer") lines.push("**Reported by:** the developer, from Reviewist's Live window");
    else {
      const who = report.user.name ? `${noMentions(report.user.name.replace(/[\r\n]/g, " "))} (user ${code(report.user.id)})` : `user ${code(report.user.id)}`;
      lines.push(`**Reported by:** ${who}, from the app's feedback`);
    }
    const meta: Record<string, unknown> = { ...report, errors: report.errors?.slice(0, errorsShown), replies: undefined };
    if (!detail.html) delete meta.html;
    if (!detail.snippet) delete meta.snippet;
    if (screenshotUrl) meta.screenshot = screenshotUrl;
    else delete meta.screenshot;
    return `${lines.join("\n")}\n\n${hidden(reportMarker, meta)}\n`;
  };
  for (let shown = report.errors?.length ?? 0; shown > 0; shown--) {
    const body = build(shown);
    if (body.length <= maxGithubBody) return body;
  }
  for (const detail of [{ html: true, snippet: true }, { html: false, snippet: true }]) {
    const body = build(0, detail);
    if (body.length <= maxGithubBody) return body;
  }
  return build(0, { html: false, snippet: false });
}

/** The body with its hidden report given a new status. */
export function withStatus(body: string, status: NoteStatus): string {
  const meta = readReportMeta(body);
  if (typeof meta !== "object" || meta === null) return body;
  const m = lastMatch(body, reportMarker) as RegExpExecArray;
  return body.slice(0, m.index) + hidden(reportMarker, { ...meta, status }) + body.slice(m.index + m[0].length);
}

/** A reply as an issue comment: who and who sees it, then the words. */
export function commentBody(reply: ReportReply): string {
  const head = `**${noMentions(reply.by.replace(/[\r\n*]/g, " "))}** (${reply.author}, ${reply.visibility === "public" ? "the user sees this" : "internal"}):`;
  const text = reply.author === "user" ? fence(noMentions(reply.text)) : noMentions(reply.text);
  return `${head}\n\n${text}\n\n${hidden(replyMarker, { schemaVersion: reportSchemaVersion, ...reply })}\n`.slice(0, maxGithubBody);
}
