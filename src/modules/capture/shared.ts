/**
 * The capture module's shared part: what a page sends and its checks. It uses neither Node nor
 * the DOM, so the browser, Reviewist's server and a developer's own server can all use it.
 */
export { CaptureError, limits, parseDevice, parseMark, parsePageCapture, parsePageError, parsePagePath, parseScreenshot } from "./page-capture.ts";
export type { ComponentStep, PageCapture, PageError } from "./page-capture.ts";
