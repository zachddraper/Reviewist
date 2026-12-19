/**
 * Public API of the overlay module, on the PC: the script added to every page, and the
 * routes that receive its notes. The browser code is in client/.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import { configGlobal, type OverlayConfig } from "./config.ts";

export type { OverlayConfig, UpdateNotice } from "./config.ts";
export { notesPath } from "./config.ts";
export { BadRequest as SentNoteError, noteRoutes, parseSentNote, titleFrom } from "./receive.ts";
export type { ReceiveContext, SentNote } from "./receive.ts";

/** The built browser code. `npm run build` writes it next to this module. */
export const bundleUrl = new URL("./overlay.client.js", import.meta.url);

/**
 * Reads a built bundle, and reads it again whenever a rebuild replaces it, so a refresh picks
 * up a new overlay while `reviewist dev` keeps running. Server-side code isn't reloaded.
 * If the file goes missing or can't be read mid-rebuild, the last good bundle is served.
 */
export function bundleReader(url: URL): () => string {
  let cached: { code: string; stamp: string } | undefined;
  return () => {
    try {
      const st = fs.statSync(url);
      const stamp = `${st.mtimeMs}:${st.size}`;
      if (cached?.stamp !== stamp) cached = { code: fs.readFileSync(url, "utf8"), stamp };
    } catch (err) {
      if (!cached) throw new Error(`The overlay isn't built (${url.pathname}). Run: npm run build`, { cause: err });
    }
    return cached.code;
  };
}

const loadBundle = bundleReader(bundleUrl);

let lastVersion: { code: string; version: string } | undefined;
/** A short fingerprint of a bundle's code. */
export function versionOf(code: string): string {
  if (lastVersion?.code !== code) lastVersion = { code, version: crypto.createHash("sha256").update(code).digest("hex").slice(0, 16) };
  return lastVersion.version;
}

/** The fingerprint of the bundle served now. */
export const bundleVersion = (): string => versionOf(loadBundle());

/** The script for `/__reviewist/overlay.js`: the config, then the overlay. */
export function overlayScript(config: Omit<OverlayConfig, "bundle">, code: string = loadBundle()): string {
  // JSON can hold U+2028 and "</script>", which are safe here because this is served as its
  // own file, never inline. Escape "<" anyway so it stays inert if that ever changes.
  const json = JSON.stringify({ ...config, bundle: versionOf(code) }).replace(/</g, "\\u003c");
  return `window.${configGlobal} = ${json};\n${code}`;
}
