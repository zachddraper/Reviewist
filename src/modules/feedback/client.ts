/**
 * The feedback package's browser part (`reviewist/feedback`), with no interface of its own:
 * the developer's button and form, or the optional template, call it. It keeps the page's
 * errors, lets the user point at part of the screen, captures what a report needs, and talks
 * to the developer's feedback route.
 *
 * Built from the same capture pieces as Reviewist's dev overlay, with live-app safety on:
 * what was typed in fields is hidden in screenshots, password fields are always blank, and no
 * marked HTML, code location or snippet is taken.
 */
import { boxAround, describeDevice, keepErrors, markFor, pointAt, recentErrors, screenshot, selectorOf, type Box, type PointResult } from "../capture/client.ts";
import { type FeedbackApi, feedbackApi, type FeedbackApiOptions } from "./api.ts";
import { feedbackLimits, type ReportCapture } from "./shared.ts";

export { FeedbackError } from "./api.ts";
export type { FeedbackApi, FeedbackApiOptions, FeedbackReport } from "./api.ts";
export * from "./shared.ts";
export type { Box, PointResult } from "../capture/client.ts";

export type FeedbackOptions = FeedbackApiOptions & {
  /** Your app's version, sent with each report. */
  appVersion?: string;
  /** Keep the page's errors to send with reports. Default on. */
  errors?: boolean;
  /** Hide what was typed in fields in screenshots. Default on; password fields are blank either way. */
  hideText?: boolean;
  /** Your own elements to leave out of screenshots and to look through when pointing, such as the report form. */
  ignore?: (node: Node) => boolean;
};

export type CaptureOptions = {
  /** The element the report is about. Its outline is marked on the screenshot. */
  element?: Element;
  /** An area the report is about, in window pixels, such as one `pointAt` gave. */
  box?: Box;
  /** Whether the mark is an item or an area. Default: an area when `box` is given. A `pointAt` result sets it. */
  kind?: "item" | "box";
  /** Take a screenshot. Default on. */
  screenshot?: boolean;
};

export type Feedback = FeedbackApi & {
  /** Page, device, app version, recent errors and a screenshot, with the mark if there is one. */
  capture(options?: CaptureOptions): Promise<ReportCapture>;
  /** Lets the user tap or click an item, or drag over an area. Undefined if they press Escape. */
  pointAt(options?: { signal?: AbortSignal }): Promise<PointResult | undefined>;
  /** Stops keeping errors. */
  stop(): void;
};

/** Marked by the package itself, so its own pointing shield is never in a screenshot. */
const ownPart = (n: Node) => n instanceof Element && n.hasAttribute("data-reviewist-point");

export function createFeedback(options: FeedbackOptions = {}): Feedback {
  const stopErrors = options.errors === false || typeof window === "undefined" ? () => {} : keepErrors();
  const ignore = (n: Node) => ownPart(n) || !!options.ignore?.(n);
  const api = feedbackApi(options);

  async function capture(opts: CaptureOptions = {}): Promise<ReportCapture> {
    const out: ReportCapture = {
      page: (location.pathname + location.search + location.hash).slice(0, 2048),
      device: describeDevice(navigator.userAgent, window.innerWidth, window.innerHeight, window.devicePixelRatio, navigator.maxTouchPoints),
    };
    if (options.appVersion) out.appVersion = options.appVersion.slice(0, feedbackLimits.appVersion);
    const box = opts.box ?? (opts.element ? boxAround([opts.element]) : undefined);
    if (box) out.mark = markFor(opts.kind ?? (opts.box ? "box" : "item"), box, opts.element, selectorOf);
    const errors = options.errors === false ? [] : recentErrors(feedbackLimits.errors);
    if (errors.length) out.errors = errors;
    if (opts.screenshot !== false) {
      const shot = await screenshot(box, { skip: ignore, hideText: options.hideText !== false });
      if (shot) out.screenshot = shot;
    }
    return out;
  }

  return {
    ...api,
    capture,
    pointAt: (opts = {}) => pointAt({ ignore, ...(opts.signal ? { signal: opts.signal } : {}) }),
    stop: stopErrors,
  };
}
