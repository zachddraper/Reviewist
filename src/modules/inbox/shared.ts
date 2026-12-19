/**
 * The notes panel's list rules, shared with the feedback template's lists (v1.1) so there is
 * one set of rules, not a second list. Uses neither Node nor the DOM.
 */

/** Whether any of a row's fields holds what was typed, ignoring case. An empty search matches all. */
export function matchesSearch(query: string, fields: readonly (string | undefined)[]): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return fields.some((v) => !!v && v.toLowerCase().includes(q));
}

export type StatusChip = { status: string; count: number };

/**
 * The status chips over a list: All (status "") with every item, then each status in `order`
 * with its count, leaving out the empty ones unless it's the chip that is on.
 */
export function statusChips<T>(items: readonly T[], order: readonly string[], statusOf: (item: T) => string, current = ""): StatusChip[] {
  const counts = order.map((status) => ({ status, count: items.filter((i) => statusOf(i) === status).length }));
  return [{ status: "", count: items.length }, ...counts.filter((c) => c.count > 0 || c.status === current)];
}

/** The notes panel's two windows (decision 0036): Dev holds `reviewist/` notes, Live the live app's records. */
export const workspaces = ["dev", "live"] as const;
export type Workspace = (typeof workspaces)[number];
export const isWorkspace = (v: unknown): v is Workspace => v === "dev" || v === "live";

/** Which window a session's item belongs to: a live record is `live:<id>`, anything else a note. */
export const workspaceOfRef = (ref: string): Workspace => (ref.startsWith("live:") ? "live" : "dev");

/** The sessions each window's Sessions tab lists: a session goes where its first item is. */
export function sessionsIn<T extends { notes: readonly string[] }>(runs: readonly T[], workspace: Workspace): T[] {
  return runs.filter((r) => workspaceOfRef(r.notes[0] ?? "") === workspace);
}
