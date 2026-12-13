/**
 * Public API of the capture module, on the PC: turning what a page sent into a note's
 * screenshot, page, device, version and commit, code location and snippet.
 * The browser half is in client.ts.
 */
import { commitInfo } from "../../core/git.ts";
import type { Mark, NoteFields } from "../notes/index.ts";
import { errorDetails } from "./error-location.ts";
import { locate } from "./locate.ts";
import type { PageCapture } from "./page-capture.ts";
import { appVersion } from "./project-files.ts";
import type { LocateContext } from "./source-maps.ts";

export { CaptureError, limits, parsePageCapture } from "./page-capture.ts";
export type { ComponentStep, PageCapture, PageError } from "./page-capture.ts";
export type { FetchDev, LocateContext } from "./source-maps.ts";
export { locate } from "./locate.ts";
export { findComponent } from "./find-component.ts";
export { elementFrame, parseStack } from "./stack.ts";

export const screenshotFile = "screenshot.jpg";

export type Captured = {
  fields: Pick<
    NoteFields,
    "page" | "device" | "mark" | "appVersion" | "commit" | "codeLocation" | "snippet" | "snippetLanguage" | "html" | "screenshot" | "error"
  >;
  /** Files for the note's folder. */
  files: Record<string, Uint8Array>;
};

function jpeg(dataUrl: string | undefined): Uint8Array | undefined {
  if (!dataUrl) return undefined;
  const bytes = Buffer.from(dataUrl.slice(dataUrl.indexOf(",") + 1), "base64");
  // A JPEG starts with FF D8 FF; anything else is dropped rather than saved.
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? bytes : undefined;
}

/** Everything a note keeps about where and how it was made. */
export async function capture(page: PageCapture, ctx: LocateContext): Promise<Captured> {
  const commit = commitInfo(ctx.projectDir);
  // A note about an error points at where it was thrown; otherwise at the marked item.
  const failed = page.error ? await errorDetails(page.error, ctx) : undefined;
  const location = failed?.location ?? (page.components ? await locate(page.components, ctx) : undefined);
  const codeLocation = location ? [...location.text] : [];
  if (commit) {
    codeLocation.push(`Commit: ${commit.commit}${commit.uncommitted ? ", with uncommitted changes" : ", no uncommitted changes"}`);
  }
  const mark: Mark = { ...page.mark };
  const shot = jpeg(page.screenshot);
  return {
    fields: {
      page: page.page,
      device: page.device,
      mark,
      appVersion: appVersion(ctx.projectDir),
      commit: commit?.commit,
      codeLocation: codeLocation.length ? codeLocation.join("\n") : undefined,
      snippet: location?.snippet,
      snippetLanguage: location?.language,
      html: page.html,
      screenshot: shot ? screenshotFile : undefined,
      error: failed?.text,
    },
    files: shot ? { [screenshotFile]: shot } : {},
  };
}
