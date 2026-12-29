/** Public API of the capture module in the browser: what the page can tell about a marked item. */
export { describeDevice } from "./client/device.ts";
export { deviceNow, pageNow } from "./client/here.ts";
export { keepErrors, latestError, recentErrors, seenErrors } from "./client/errors.ts";
export type { SeenError } from "./client/errors.ts";
export { htmlOf } from "./client/html.ts";
export { areaAround, boxAround, boxFrom, elementAt, hoverOutline, markFor, pointAt, pointer, slop, viewportNow } from "./client/point.ts";
export type { Pointed, PointerOptions, PointResult } from "./client/point.ts";
export { inspect, inspectArea } from "./client/react.ts";
export type { Inspected } from "./client/react.ts";
export { screenshot } from "./client/screenshot.ts";
export type { Box, ScreenshotOptions } from "./client/screenshot.ts";
export { selectorOf } from "./client/selector.ts";
export type { ComponentStep, PageCapture, PageError } from "./page-capture.ts";
