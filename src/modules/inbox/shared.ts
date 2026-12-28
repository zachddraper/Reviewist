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
