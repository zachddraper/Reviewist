/**
 * Public API of the overlay module, on the PC: the script added to every page, and the
 * routes that receive its notes. The browser code is in client/.
 */
import fs from "node:fs";
import { configGlobal, type OverlayConfig } from "./config.ts";

export type { OverlayConfig } from "./config.ts";
export { notesPath } from "./config.ts";
export { noteRoutes, titleFrom } from "./receive.ts";
export type { ReceiveContext } from "./receive.ts";

/** The built browser code. `npm run build` writes it next to this module. */
export const bundleUrl = new URL("./overlay.client.js", import.meta.url);

let bundle: string | undefined;

function loadBundle(): string {
  if (bundle === undefined) {
    try {
      bundle = fs.readFileSync(bundleUrl, "utf8");
    } catch {
      throw new Error(`The overlay isn't built (${bundleUrl.pathname}). Run: npm run build`);
    }
  }
  return bundle;
}

/** The script for `/__reviewist/overlay.js`: the config, then the overlay. */
export function overlayScript(config: OverlayConfig, code: string = loadBundle()): string {
  // JSON can hold U+2028 and "</script>", which are safe here because this is served as its
  // own file, never inline. Escape "<" anyway so it stays inert if that ever changes.
  const json = JSON.stringify(config).replace(/</g, "\\u003c");
  return `window.${configGlobal} = ${json};\n${code}`;
}
