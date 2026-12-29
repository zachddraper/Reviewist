/**
 * Where the Report button sits so it never covers the app's own fixed buttons or tab bar:
 * 16 px in from the corner, plus the developer's offset, then lifted above any bar from
 * `avoid` that it would still overlap. No DOM, no Node, so it's tested on its own.
 */

export type Offset = { bottom?: number; left?: number; right?: number };
export type Rect = { left: number; top: number; right: number; bottom: number };

/** The button's distance from the window's bottom and side, in px, before the safe area. */
export type Spot = { bottom: number; side: number };

export const edge = 16;
export const buttonHeight = 44;
const gap = 8;

const px = (n: number | undefined) => (typeof n === "number" && Number.isFinite(n) ? Math.max(0, n) : 0);

/**
 * Lifts the button above every rect it overlaps, bottom to top. `width` is the button's own
 * width; `view` the window's size.
 */
export function spotFor(o: { offset?: Offset; side?: "left" | "right"; width: number; view: { width: number; height: number }; avoid?: Rect[] }): Spot {
  const side = edge + px(o.side === "left" ? o.offset?.left : o.offset?.right);
  let bottom = edge + px(o.offset?.bottom);
  const left = o.side === "left" ? side : o.view.width - side - o.width;
  const right = left + o.width;
  const rects = (o.avoid ?? []).filter((r) => r.right > left && r.left < right && r.bottom > r.top);
  // A bar can push the button into another one above it, so go again until nothing overlaps.
  for (let i = 0; i <= rects.length; i++) {
    const top = o.view.height - bottom - buttonHeight;
    const hit = rects.find((r) => r.top < o.view.height - bottom && r.bottom > top);
    if (!hit) break;
    bottom = Math.max(bottom, o.view.height - hit.top + gap);
  }
  return { bottom: Math.min(bottom, Math.max(edge, o.view.height - buttonHeight - edge)), side };
}
