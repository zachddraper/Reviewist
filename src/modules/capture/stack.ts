/** Reading JavaScript stack traces from Chromium, Safari and Firefox. */

export type Frame = {
  /** The function's name as the browser wrote it, such as `Object.react_stack_bottom_frame`. */
  name: string;
  url: string;
  line: number;
  column: number;
};

const located = /^(.*):(\d+):(\d+)$/;

/** The frames of a stack that name a place in a file. Others, such as native code, are left out. */
export function parseStack(stack: string): Frame[] {
  const frames: Frame[] = [];
  for (const raw of stack.split("\n")) {
    const line = raw.trim();
    let name: string;
    let where: string;
    const chrome = /^at (?:(.+?) \((.+)\)|(.+))$/.exec(line);
    if (chrome) {
      name = chrome[1] ?? "";
      where = (chrome[2] ?? chrome[3]) as string;
    } else {
      const at = line.indexOf("@");
      if (at < 0) continue;
      name = line.slice(0, at);
      where = line.slice(at + 1);
    }
    const m = located.exec(where);
    if (!m) continue;
    frames.push({ name: name.trim(), url: m[1] as string, line: Number(m[2]), column: Number(m[3]) });
  }
  return frames;
}

/** The last part of a frame's name: `exports.jsxDEV` gives `jsxDEV`. */
export const shortName = (name: string) => name.split(".").at(-1) ?? name;

/** React's own frames around the place an element was written. */
const reactFrames = new Set(["fakeJSXCallSite", "jsxDEV", "jsx", "jsxs", "createElement", "cloneElement"]);
const reactBottom = "react_stack_bottom_frame";

/**
 * The frame of a React development stack that points at where an element was written: the
 * one named after its component, else the first that isn't React's own.
 */
export function elementFrame(stack: string, component: string): Frame | undefined {
  const frames = parseStack(stack);
  const bottom = frames.findIndex((f) => shortName(f.name) === reactBottom);
  const own = (bottom < 0 ? frames : frames.slice(0, bottom)).filter((f) => !reactFrames.has(shortName(f.name)));
  return own.find((f) => shortName(f.name) === component) ?? own[0];
}
