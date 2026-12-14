/**
 * What the page sends with a note, and the checks it must pass on the PC. Everything in it
 * comes from the page, so it is data: limited in size, never run and never trusted as markup.
 * Shared by the browser and the PC, so it uses neither the DOM nor Node.
 */

/** One step from the marked item up through the components it sits in. */
export type ComponentStep = {
  /** The component's name, such as OrderRow. */
  name: string;
  /**
   * React's development stack for where this step's element was written: for the first step,
   * the marked item inside `name`; after that, where `name` itself is used.
   */
  stack?: string;
  /** Older React versions give "file:line:column" instead of a stack. */
  source?: string;
};

export type PageCapture = {
  /** Path, query and hash of the page, without the address. */
  page: string;
  device: string;
  mark: {
    kind: "item" | "box";
    x: number;
    y: number;
    width: number;
    height: number;
    viewport: string;
    selector?: string;
  };
  /** Empty when the page has no components Reviewist can see. */
  components?: ComponentStep[];
  html?: string;
  /** A JPEG as a data address. */
  screenshot?: string;
  /** An error the note is about, such as one in Next.js's error popup (step 6). */
  error?: PageError;
};

/** An error as the page saw it. Its stack is mapped to the source on the PC. */
export type PageError = {
  /** What kind, as the framework names it, such as "Runtime Error". */
  kind?: string;
  message: string;
  stack?: string;
  /** Where the framework says it happened, such as "src/app/page.tsx (8:21)". */
  location?: string;
};

export const limits = {
  page: 2048,
  device: 200,
  selector: 1000,
  componentSteps: 12,
  componentName: 200,
  stack: 20_000,
  errorMessage: 4000,
  html: 50_000,
  /** Base64 characters, about 9 MB of JPEG. */
  screenshot: 12_000_000,
} as const;

export class CaptureError extends Error {}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function text(v: unknown, name: string, max: number, required = false): string | undefined {
  if (v === undefined || v === null || v === "") {
    if (required) throw new CaptureError(`${name} is missing.`);
    return undefined;
  }
  if (typeof v !== "string") throw new CaptureError(`${name} must be text.`);
  if (v.length > max) throw new CaptureError(`${name} is longer than ${max} characters.`);
  return v;
}

function num(v: unknown, name: string): number {
  if (typeof v !== "number" || !Number.isFinite(v) || Math.abs(v) > 10_000_000) throw new CaptureError(`${name} must be a number.`);
  return v;
}

/** Checks what a page sent. Throws CaptureError with the first problem. */
export function parsePageCapture(value: unknown): PageCapture {
  if (!isObject(value)) throw new CaptureError("The capture must be an object.");
  const page = text(value.page, "page", limits.page, true) as string;
  if (!page.startsWith("/")) throw new CaptureError("page must start with /.");
  const device = text(value.device, "device", limits.device, true) as string;

  const m = value.mark;
  if (!isObject(m)) throw new CaptureError("mark is missing.");
  if (m.kind !== "item" && m.kind !== "box") throw new CaptureError("mark.kind must be item or box.");
  const viewport = text(m.viewport, "mark.viewport", 40, true) as string;
  if (!/^\d{1,6}x\d{1,6}$/.test(viewport)) throw new CaptureError("mark.viewport must look like 390x844.");
  const selector = text(m.selector, "mark.selector", limits.selector);
  const mark: PageCapture["mark"] = {
    kind: m.kind,
    x: num(m.x, "mark.x"),
    y: num(m.y, "mark.y"),
    width: num(m.width, "mark.width"),
    height: num(m.height, "mark.height"),
    viewport,
    ...(selector ? { selector } : {}),
  };

  let components: ComponentStep[] | undefined;
  if (value.components !== undefined && value.components !== null) {
    if (!Array.isArray(value.components)) throw new CaptureError("components must be a list.");
    if (value.components.length > limits.componentSteps) throw new CaptureError(`components has more than ${limits.componentSteps} steps.`);
    components = value.components.map((c, i) => {
      if (!isObject(c)) throw new CaptureError(`components[${i}] must be an object.`);
      const name = text(c.name, `components[${i}].name`, limits.componentName, true) as string;
      const stack = text(c.stack, `components[${i}].stack`, limits.stack);
      const source = text(c.source, `components[${i}].source`, 2048);
      return { name, ...(stack ? { stack } : {}), ...(source ? { source } : {}) };
    });
  }

  let error: PageError | undefined;
  if (value.error !== undefined && value.error !== null) {
    const e = value.error;
    if (!isObject(e)) throw new CaptureError("error must be an object.");
    const message = text(e.message, "error.message", limits.errorMessage, true) as string;
    const kind = text(e.kind, "error.kind", 100);
    const stack = text(e.stack, "error.stack", limits.stack);
    const location = text(e.location, "error.location", 1000);
    error = { message, ...(kind ? { kind } : {}), ...(stack ? { stack } : {}), ...(location ? { location } : {}) };
  }

  const html = text(value.html, "html", limits.html);
  const screenshot = text(value.screenshot, "screenshot", limits.screenshot);
  if (screenshot && !screenshot.startsWith("data:image/jpeg;base64,")) throw new CaptureError("screenshot must be a JPEG.");
  return {
    page,
    device,
    mark,
    ...(components?.length ? { components } : {}),
    ...(html ? { html } : {}),
    ...(screenshot ? { screenshot } : {}),
    ...(error ? { error } : {}),
  };
}
