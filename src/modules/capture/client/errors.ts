/**
 * Keeping the errors a page throws, so a note or a report can say what went wrong just before
 * it. Used by the dev overlay (through `nextjs-errors`) and by the feedback package. Text kept
 * here is data only: it is never shown as markup or run.
 */
import type { PageError } from "../page-capture.ts";

export type SeenError = PageError & { at: number };

/** Most errors kept. */
const keep = 20;

/**
 * Where the list lives: on the window, so an overlay that reloads itself, or the overlay and
 * the feedback package on the same page, share one list.
 */
type Holder = { __reviewistErrors?: SeenError[] };
const holder = (): Holder => window as unknown as Holder;

const clean = (message: string) => message.replace(/^Uncaught\s+/, "").replace(/^(\w*Error):\s*/, "").trim();

/**
 * Starts keeping the errors the page throws. Call as early as possible; it starts once per
 * page, so a second call finds what the first one saw. Returns a function that stops it.
 */
export function keepErrors(): () => void {
  const h = holder();
  if (h.__reviewistErrors) return () => {};
  const list: SeenError[] = (h.__reviewistErrors = []);
  const add = (value: unknown, fallback: string) => {
    const err = value instanceof Error ? value : undefined;
    const message = clean(err?.message ?? (typeof value === "string" ? value : fallback)).slice(0, 4000);
    if (!message) return;
    const stack = err?.stack?.slice(0, 20_000);
    if (list.some((e) => e.message === message && e.stack === stack)) return;
    list.push({ message, ...(err && err.name !== "Error" ? { kind: err.name } : {}), ...(stack ? { stack } : {}), at: Date.now() });
    if (list.length > keep) list.shift();
  };
  const onError = (e: ErrorEvent) => add(e.error, e.message);
  const onRejection = (e: PromiseRejectionEvent) => add(e.reason, "Unhandled promise rejection");
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
    if (h.__reviewistErrors === list) delete h.__reviewistErrors;
  };
}

/** Errors seen so far, newest last. */
export const seenErrors = (): readonly SeenError[] => holder().__reviewistErrors ?? [];

const plain = (e: SeenError): PageError => ({
  message: e.message,
  ...(e.kind ? { kind: e.kind } : {}),
  ...(e.stack ? { stack: e.stack } : {}),
  ...(e.location ? { location: e.location } : {}),
});

/** The newest error the page threw, if any. */
export function latestError(): PageError | undefined {
  const e = seenErrors().at(-1);
  return e ? plain(e) : undefined;
}

/** Up to `most` errors from the last `withinMs`, oldest first. */
export function recentErrors(most = 10, withinMs = 10 * 60_000): PageError[] {
  const since = Date.now() - withinMs;
  return seenErrors().filter((e) => e.at >= since).slice(-most).map(plain);
}
