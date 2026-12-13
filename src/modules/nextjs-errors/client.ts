/**
 * Public API of the nextjs-errors module in the page (step 6): noticing Next.js errors, reading
 * Next.js's error popup and Issues pill, and remembering which errors were already offered as
 * bugs. Everything here reads Next.js's dev tools, which are Next.js internals: an update can
 * break it, and then Reviewist simply offers and fills in less. Text read here is data only.
 */
import type { PageError } from "../capture/client.ts";

declare global {
  interface Window {
    /** Errors the page threw, kept from the first overlay load across overlay reloads. */
    __reviewistErrors?: SeenError[];
  }
}

export type SeenError = PageError & { at: number };

/** Most errors kept. */
const keep = 20;

const portal = () => document.querySelector("nextjs-portal")?.shadowRoot ?? undefined;

const clean = (message: string) => message.replace(/^Uncaught\s+/, "").replace(/^(\w*Error):\s*/, "").trim();

/**
 * Starts keeping the errors the page throws. Call before the app's own code runs; it is kept
 * once per page, so a reloaded overlay finds what the first one saw.
 */
export function collectErrors(): void {
  if (window.__reviewistErrors) return;
  const list: SeenError[] = (window.__reviewistErrors = []);
  const add = (value: unknown, fallback: string) => {
    const err = value instanceof Error ? value : undefined;
    const message = clean(err?.message ?? (typeof value === "string" ? value : fallback)).slice(0, 4000);
    if (!message) return;
    const stack = err?.stack?.slice(0, 20_000);
    if (list.some((e) => e.message === message && e.stack === stack)) return;
    list.push({ message, ...(err && err.name !== "Error" ? { kind: err.name } : {}), ...(stack ? { stack } : {}), at: Date.now() });
    if (list.length > keep) list.shift();
  };
  window.addEventListener("error", (e) => add(e.error, e.message));
  window.addEventListener("unhandledrejection", (e) => add(e.reason, "Unhandled promise rejection"));
}

/** Errors seen so far, newest last. */
export const seenErrors = (): readonly SeenError[] => window.__reviewistErrors ?? [];

/** How many issues Next.js's badge shows, or 0. */
export function issueCount(): number {
  const n = Number(portal()?.querySelector("[data-issues-count]")?.textContent?.trim());
  return Number.isFinite(n) ? n : 0;
}

/** Next.js's error popup, while it is open. */
export const errorPopup = (): Element | undefined => portal()?.querySelector("[data-nextjs-dialog]") ?? undefined;

/** Next.js's Issues pill on its badge, while it shows. */
export const issuesPill = (): Element | undefined => portal()?.querySelector("[data-issues]") ?? undefined;

/** "src/app/page.tsx (8:21)" as "src/app/page.tsx:8:21", which a stack line can hold. */
const asStackPlace = (place: string) => place.replace(/\s*\((\d+):(\d+)\)\s*$/, ":$1:$2").trim();

/** The error the popup shows now: its kind, message, where it happened, and its stack. */
export function readPopup(): PageError | undefined {
  const root = portal();
  const dialog = errorPopup();
  if (!root || !dialog) return undefined;
  const text = (sel: string) => dialog.querySelector(sel)?.textContent?.trim() || undefined;
  const message = (text("#nextjs__container_errors_desc") ?? "").slice(0, 4000);
  if (!message) return undefined;
  const kind = text("#nextjs__container_errors_label")?.slice(0, 100);
  const location = text("[data-nextjs-codeframe] [data-text]")?.replace(/\s*@.*$/, "").slice(0, 1000);
  const frames = [...dialog.querySelectorAll("[data-nextjs-call-stack-frame]")].slice(0, 30).map((f) => {
    const name = f.querySelector("button[aria-label]")?.getAttribute("aria-label")?.replace(/^Open (.+) in editor$/, "$1") ?? "";
    const place = f.querySelector("[data-has-original-code-frame], span")?.textContent?.trim() ?? "";
    return place ? `    at ${name || "<anonymous>"} (${asStackPlace(place)})` : "";
  }).filter(Boolean);
  // The page's own stack, when it threw the same error, has more frames than the popup shows.
  const own = [...seenErrors()].reverse().find((e) => e.message === message);
  const stack = own?.stack ?? (frames.length ? `${kind ?? "Error"}: ${message}\n${frames.join("\n")}` : undefined);
  return { message, ...(kind ? { kind } : {}), ...(location ? { location } : {}), ...(stack ? { stack: stack.slice(0, 20_000) } : {}) };
}

/** The newest error the page threw, for a note marked on the Issues pill with the popup shut. */
export function latestError(): PageError | undefined {
  const e = seenErrors().at(-1);
  if (!e) return undefined;
  return { message: e.message, ...(e.kind ? { kind: e.kind } : {}), ...(e.stack ? { stack: e.stack } : {}), ...(e.location ? { location: e.location } : {}) };
}

/**
 * What a point marks in Next.js's dev tools: the Issues pill or the error popup, and the error
 * it shows. Undefined when the point isn't on either.
 */
export function errorAt(x: number, y: number): { element: Element; error?: PageError } | undefined {
  const root = portal();
  if (!root) return undefined;
  // The list also holds what lies outside Next.js's dev tools, such as Reviewist's own overlay.
  const hit = root.elementsFromPoint(x, y).find((e) => e.getRootNode() === root);
  if (!hit) return undefined;
  const dialog = hit.closest("[data-nextjs-dialog], [data-nextjs-dialog-overlay], [data-nextjs-error-overlay-nav]");
  if (dialog) return { element: errorPopup() ?? dialog, error: readPopup() };
  const pill = hit.closest("[data-issues]");
  if (pill) return { element: pill, error: readPopup() ?? latestError() };
  return undefined;
}

/** One error, however often it is thrown: its message, which Next.js's popup and the page both give. */
export const errorKey = (e: PageError): string => e.message.slice(0, 300);

/** Errors already offered as a bug, kept in the browser for each app, so each asks once. */
export function askedOnce(app: string) {
  const key = `reviewist.askedErrors.${app}`;
  const read = (): string[] => {
    try {
      const v = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown;
      return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  };
  return {
    has: (e: PageError) => read().includes(errorKey(e)),
    add(e: PageError) {
      const list = read().filter((k) => k !== errorKey(e));
      list.push(errorKey(e));
      try {
        localStorage.setItem(key, JSON.stringify(list.slice(-200)));
      } catch {
        // Storage full or blocked: it may ask again, which is harmless.
      }
    },
  };
}

/**
 * Watches for a new error Next.js reports and offers each error once: when Next.js's issue
 * count goes up, or its popup shows an error not offered before. `offer` returns false while
 * Reviewist is busy, and the error waits until it isn't.
 */
export function watchNewErrors(app: string, offer: (error: PageError) => boolean, every: (fn: () => void, ms: number) => void): void {
  const asked = askedOnce(app);
  let lastCount = issueCount();
  let lastSeen = seenErrors().length;
  let pending: PageError | undefined;
  every(() => {
    const count = issueCount();
    const seen = seenErrors().length;
    const grew = count > lastCount || (count > 0 && seen > lastSeen);
    lastCount = count;
    lastSeen = seen;
    if (count === 0) return void (pending = undefined);
    const popup = readPopup();
    if (popup && !asked.has(popup)) pending = popup;
    else if (grew) pending = latestError();
    if (!pending || asked.has(pending)) return void (pending = undefined);
    if (offer(pending)) {
      asked.add(pending);
      pending = undefined;
    }
  }, 1000);
}
