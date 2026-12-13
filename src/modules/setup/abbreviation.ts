/** The app's abbreviation, the start of every note ID (FB in FB-000042). */

const valid = /^[A-Z][A-Z0-9]{1,5}$/;

export function checkAbbreviation(value: string): string | undefined {
  if (!valid.test(value)) return "An abbreviation is 2 to 6 capital letters or digits, starting with a letter, such as FB.";
  return undefined;
}

/** Suggests one from the app's name: the first letters of its words, or of its one word. */
export function suggestAbbreviation(name: string, taken: ReadonlySet<string>): string {
  const words = name
    .replace(/^@[^/]+\//, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .split(/[^A-Za-z0-9]+/)
    .filter((w) => /^[A-Za-z]/.test(w));
  let base =
    words.length >= 2
      ? words.map((w) => w[0]).join("").slice(0, 4)
      : (words[0] ?? "app").replace(/[^A-Za-z0-9]/g, "").slice(0, 2);
  base = base.toUpperCase();
  if (base.length < 2) base = `${base}X`;
  if (!taken.has(base)) return base;
  for (let i = 2; ; i++) {
    const candidate = `${base.slice(0, 5)}${i}`;
    if (!taken.has(candidate)) return candidate;
  }
}
