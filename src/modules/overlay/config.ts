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
};

/** Where the page sends notes. */
export const notesPath = "/__reviewist/api/notes";
/** Header that marks Reviewist's own requests; see the gateway. */
export const requestHeader = "x-reviewist";

/** The global the config is put in, ahead of the overlay's code. */
export const configGlobal = "__reviewistConfig";
