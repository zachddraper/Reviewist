/** Small text helpers for the template: when, how many, and which picture is safe to show. No DOM. */

/** "Today 9:41", "Yesterday", or "Dec 9" (with the year when it isn't this one). */
export function when(iso: string, now = new Date(), locale?: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((day(now) - day(d)) / 86_400_000);
  if (days === 0) return `Today ${d.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })}`;
  if (days === 1) return "Yesterday";
  return d.toLocaleDateString(locale, { month: "short", day: "numeric", ...(d.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }) });
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** A screenshot the template may put in an img: a JPEG or PNG data address, or an https or same-site link. */
export function safePicture(src: string | undefined): string | undefined {
  if (!src) return undefined;
  if (/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(src)) return src;
  if (/^https:\/\//i.test(src) || (src.startsWith("/") && !src.startsWith("//"))) return src;
  return undefined;
}

/** The first line of a report, for a list row. */
export const firstLine = (text: string) => text.trim().split("\n")[0] ?? "";
