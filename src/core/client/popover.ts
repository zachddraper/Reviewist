/**
 * Popovers that grow out of a button and shrink back into it, for Reviewist's own panels in
 * the page. Browser only.
 */

/** A button's box in window pixels, such as from getBoundingClientRect. */
export type Anchor = { left: number; top: number; right: number; bottom: number; width: number; height: number };

/** The gap between Next.js's badge and its menu, which Reviewist's controls imitate. */
export const gap = 9;
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Places `el` (position: fixed) on its anchor: above it when the anchor is in the bottom half of
 * the window, below it otherwise, lined up with the anchor's side of the screen and kept on
 * screen. With `height` it takes that height, as far as there's room; else it fits its content.
 * `lift` raises it, such as over an on-screen keyboard.
 */
export function placePopover(el: HTMLElement, a: Anchor, options: { width: number; height?: number; lift?: number }): void {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const width = Math.min(options.width, vw - 2 * gap);
  const leftSide = a.left + a.width / 2 < vw / 2;
  const left = Math.max(gap, Math.min(vw - gap - width, leftSide ? a.left : a.right - width));
  const above = a.top + a.height / 2 > vh / 2;
  const bottom = Math.max(vh - a.top + gap, options.lift ?? 0);
  const room = Math.max(160, above ? vh - bottom - gap : vh - a.bottom - 2 * gap);
  const s = el.style;
  Object.assign(s, { left: `${left}px`, width: `${width}px`, right: "auto", maxHeight: `${room}px` });
  s.height = options.height ? `${Math.min(options.height, room)}px` : "";
  if (above) Object.assign(s, { top: "auto", bottom: `${bottom}px` });
  else Object.assign(s, { bottom: "auto", top: `${a.bottom + gap}px` });
  const x = a.left + a.width / 2 - left;
  s.transformOrigin = above ? `${x}px calc(100% + ${gap + a.height / 2}px)` : `${x}px ${-(gap + a.height / 2)}px`;
}

/** Grows `el` out of the point its transform origin names. */
export function grow(el: HTMLElement): void {
  if (still()) return;
  el.animate?.([{ transform: "scale(0.05)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], { duration: 200, easing: "cubic-bezier(.2,.8,.2,1)" });
}

/** Shrinks `el` back into that point, then removes it. Meanwhile it's inert and marked as closing. */
export function shrink(el: HTMLElement): void {
  if (still() || !el.animate) return el.remove();
  el.style.pointerEvents = "none";
  el.inert = true;
  el.dataset.closing = "";
  const a = el.animate([{ transform: "scale(1)", opacity: 1 }, { transform: "scale(0.05)", opacity: 0 }], { duration: 160, easing: "cubic-bezier(.4,0,.7,.2)", fill: "forwards" });
  a.onfinish = () => el.remove();
}

/** Removes, at once, any of `root`'s popovers still shrinking, so a new one never sits beside an old one. */
export function dropClosing(root: ParentNode): void {
  for (const e of root.querySelectorAll("[data-closing]")) e.remove();
}
