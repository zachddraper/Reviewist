/** What the overlay in the page is told when it loads. Shared by the browser and the PC. */
export type OverlayConfig = {
  /** The app's abbreviation, such as FB. */
  app: string;
  appName: string;
  /** The framework profile in effect: nextjs, react or other. */
  profile: string;
  /** Seconds to hold on a phone before dragging draws a box. */
  holdTime: number;
  /** Long-press on a phone, right-click on desktop. */
  longPress: boolean;
  /** Next.js: offer to save each new error as a bug (step 6). */
  offerErrors: boolean;
  /** Which overlay bundle this is, so the page can tell when a newer one is served. */
  bundle: string;
  /** Dev auto-update is on (decision 0006): reload itself after an update (decision 0009). */
  devUpdate: boolean;
};

/**
 * Dev auto-update, as `/__reviewist/status` reports it under `update` while the setting is on.
 * The page offers a reload when `bundle` differs from its own.
 */
export type UpdateNotice = {
  state: "idle" | "checking" | "updating" | "stopped";
  message?: string;
  /** Server-side parts changed: `reviewist dev` needs a restart. */
  restart: boolean;
  /** The overlay bundle served now. */
  bundle: string;
};

/** Where the page sends notes. */
export const notesPath = "/__reviewist/api/notes";
/** Header that marks Reviewist's own requests; see the gateway. */
export const requestHeader = "x-reviewist";

/** The global the config is put in, ahead of the overlay's code. */
export const configGlobal = "__reviewistConfig";
