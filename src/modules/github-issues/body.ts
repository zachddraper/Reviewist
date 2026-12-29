/**
 * The issue Reviewist suggests for a note: its title, and a body with the note, page, device,
 * version, commit, error, code location and snippet. The marked HTML is left out, because it
 * can hold private data. The note's text is data: it goes in as written, quoted where needed.
 */
import type { Note } from "../notes/index.ts";
import { agentLabel } from "./agent-workflow.ts";

/** Longest body GitHub's new issue page is given in its address, in characters. */
const maxUrlBody = 6000;

function fence(code: string, language = ""): string {
  const longest = Math.max(2, ...Array.from(code.matchAll(/`+/g), (m) => m[0].length));
  const f = "`".repeat(longest + 1);
  return `${f}${language}\n${code.replace(/\r\n?/g, "\n").replace(/\n+$/, "")}\n${f}`;
}

export function issueTitle(note: Pick<Note, "title">): string {
  return note.title.replace(/\s+/g, " ").trim().slice(0, 200);
}

/** The body, in GitHub's Markdown. */
export function issueBody(note: Note): string {
  const parts: string[] = ["## What's wrong", note.text.trim() || "(no text)"];
  const where = [
    note.page && `- Page: \`${note.page.replace(/`/g, "")}\``,
    note.device && `- Device: ${note.device}`,
    note.appVersion && `- Version: ${note.appVersion}`,
    note.commit && `- Commit: ${note.commit}`,
    note.tags.length > 0 && `- Tags: ${note.tags.join(", ")}`,
  ].filter(Boolean);
  if (where.length) parts.push("## Where", where.join("\n"));
  if (note.error) parts.push("## Error", fence(note.error, "text"));
  if (note.codeLocation || note.snippet) {
    parts.push("## Code location");
    if (note.codeLocation) parts.push(note.codeLocation.split("\n").map((l) => `${l}  `).join("\n").trimEnd());
    if (note.snippet) parts.push(fence(note.snippet, note.snippetLanguage ?? ""));
  }
  if (note.screenshot) parts.push(`Screenshot: \`${note.screenshot}\` in \`reviewist/${note.id}\`. Paste it here.`);
  parts.push(`From Reviewist note ${note.id}.`);
  return parts.join("\n\n");
}

/** GitHub's new issue page for `repo`, filled in, with the `reviewist` label (kept if the person may label). A long body is cut to fit the address. */
export function newIssueUrl(repo: string, title: string, body: string, noteId: string): string {
  const cut = body.length > maxUrlBody ? `${body.slice(0, maxUrlBody)}\n\n…cut to fit. The whole note is in \`reviewist/${noteId}/NOTE.md\`.` : body;
  return `https://github.com/${repo}/issues/new?${new URLSearchParams({ title, body: cut, labels: agentLabel }).toString()}`;
}
