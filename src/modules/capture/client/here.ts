/**
 * Where a note or report was made: the page and the device, read the same way by the dev
 * overlay and the feedback package, within the limits their checks apply.
 */
import { limits } from "../page-capture.ts";
import { describeDevice } from "./device.ts";

/** The page's path, query and hash, such as "/cart?step=2". */
export const pageNow = () => (location.pathname + location.search + location.hash).slice(0, limits.page);

/** The device and browser now, such as "iPhone, Safari 27.2, 390x844 at 3x". */
export const deviceNow = () =>
  describeDevice(navigator.userAgent, window.innerWidth, window.innerHeight, window.devicePixelRatio, navigator.maxTouchPoints).slice(0, limits.device);
