/** Note IDs: the app's abbreviation, a dash and a six-digit count, such as FB-000042. */

export const maxNumber = 999_999;
const idPattern = /^([A-Z][A-Z0-9]*)-(\d{6})$/;

export function formatId(abbreviation: string, n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > maxNumber) throw new RangeError(`Note number ${n} is outside 1 to ${maxNumber}.`);
  return `${abbreviation}-${String(n).padStart(6, "0")}`;
}

/** Splits a folder name that is a note ID, or returns undefined. */
export function parseId(id: string): { abbreviation: string; number: number } | undefined {
  const m = idPattern.exec(id);
  if (!m) return undefined;
  return { abbreviation: m[1] as string, number: Number(m[2]) };
}

/**
 * Reads what a person or agent typed: `FB-000042`, `FB-42`, `fb-42`, or `42` when the app
 * is known. Returns the full ID, or undefined when it can't be one.
 */
export function resolveRef(ref: string, abbreviation?: string): string | undefined {
  const t = ref.trim().toUpperCase();
  const full = /^([A-Z][A-Z0-9]*)-0*(\d{1,6})$/.exec(t);
  if (full) {
    const n = Number(full[2]);
    if (n < 1) return undefined;
    if (abbreviation && full[1] !== abbreviation.toUpperCase()) return undefined;
    return formatId(full[1] as string, n);
  }
  const bare = /^0*(\d{1,6})$/.exec(t);
  if (bare && abbreviation) {
    const n = Number(bare[1]);
    return n < 1 ? undefined : formatId(abbreviation.toUpperCase(), n);
  }
  return undefined;
}
