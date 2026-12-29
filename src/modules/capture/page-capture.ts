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

/** Checks a mark a page sent: where it is, on what window size, and the marked item's selector. */
export function parseMark(m: unknown, name = "mark"): PageCapture["mark"] {
  if (!isObject(m)) throw new CaptureError(`${name} must be an object.`);
  if (m.kind !== "item" && m.kind !== "box") throw new CaptureError(`${name}.kind must be item or box.`);
  const viewport = text(m.viewport, `${name}.viewport`, 40, true) as string;
  if (!/^\d{1,6}x\d{1,6}$/.test(viewport)) throw new CaptureError(`${name}.viewport must look like 390x844.`);
  const selector = text(m.selector, `${name}.selector`, limits.selector);
  return {
    kind: m.kind,
    x: num(m.x, `${name}.x`),
    y: num(m.y, `${name}.y`),
    width: num(m.width, `${name}.width`),
    height: num(m.height, `${name}.height`),
    viewport,
    ...(selector ? { selector } : {}),
  };
}

/** Checks an error a page sent. */
export function parsePageError(e: unknown, name = "error"): PageError {
  if (!isObject(e)) throw new CaptureError(`${name} must be an object.`);
  const message = text(e.message, `${name}.message`, limits.errorMessage, true) as string;
  const kind = text(e.kind, `${name}.kind`, 100);
  const stack = text(e.stack, `${name}.stack`, limits.stack);
  const location = text(e.location, `${name}.location`, 1000);
  return { message, ...(kind ? { kind } : {}), ...(stack ? { stack } : {}), ...(location ? { location } : {}) };
}

/** Checks a screenshot a page sent: a JPEG as a data address. */
export function parseScreenshot(v: unknown, name = "screenshot"): string | undefined {
  const screenshot = text(v, name, limits.screenshot);
  if (screenshot && !screenshot.startsWith("data:image/jpeg;base64,")) throw new CaptureError(`${name} must be a JPEG.`);
  return screenshot;
}

/** Checks a page path a page sent: path, query and hash, without the address. */
export function parsePagePath(v: unknown, name = "page", required = true): string | undefined {
  const page = text(v, name, limits.page, required);
  if (page !== undefined && !page.startsWith("/")) throw new CaptureError(`${name} must start with /.`);
  return page;
}

/** Checks a device description a page sent, such as "iPhone, Safari 27.2, 390x844". */
export function parseDevice(v: unknown, name = "device", required = true): string | undefined {
  return text(v, name, limits.device, required);
}

/** Checks what a page sent. Throws CaptureError with the first problem. */
export function parsePageCapture(value: unknown): PageCapture {
  if (!isObject(value)) throw new CaptureError("The capture must be an object.");
  const page = parsePagePath(value.page) as string;
  const device = parseDevice(value.device) as string;

  if (value.mark === undefined || value.mark === null) throw new CaptureError("mark is missing.");
  const mark = parseMark(value.mark);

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

  const error = value.error !== undefined && value.error !== null ? parsePageError(value.error) : undefined;
  const html = text(value.html, "html", limits.html);
  const screenshot = parseScreenshot(value.screenshot);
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
