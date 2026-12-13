/** Public API of the capture module in the browser: what the page can tell about a marked item. */
export { describeDevice } from "./client/device.ts";
export { htmlOf } from "./client/html.ts";
export { inspect, inspectArea } from "./client/react.ts";
export type { Inspected } from "./client/react.ts";
export { screenshot } from "./client/screenshot.ts";
export type { Box } from "./client/screenshot.ts";
export { selectorOf } from "./client/selector.ts";
export type { ComponentStep, PageCapture, PageError } from "./page-capture.ts";
