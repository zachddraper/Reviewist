/** A picture of what is on screen, with the mark drawn on it. */
import { domToCanvas } from "modern-screenshot";

export type Box = { x: number; y: number; width: number; height: number };

function background(): string {
  for (const el of [document.body, document.documentElement]) {
    if (!el) continue;
    const c = getComputedStyle(el).backgroundColor;
    if (c && c !== "transparent" && !/rgba\(.*,\s*0\)$/.test(c)) return c;
  }
  return "#ffffff";
}

/**
 * The visible part of the page as a JPEG data address. `box` is in window pixels.
 * `skip` leaves out Reviewist's own elements. Resolves undefined if the page can't be drawn.
 */
export async function screenshot(box: Box, skip: (node: Node) => boolean): Promise<string | undefined> {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  try {
    const canvas = await domToCanvas(document.documentElement, {
      width,
      height,
      scale,
      backgroundColor: background(),
      filter: (node) => !skip(node),
      timeout: 8000,
      style: { transform: `translate(${-window.scrollX}px, ${-window.scrollY}px)`, transformOrigin: "0 0" },
    });
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.save();
      ctx.scale(canvas.width / width, canvas.height / height);
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#e5484d";
      ctx.beginPath();
      ctx.roundRect(box.x - 2, box.y - 2, box.width + 4, box.height + 4, 10);
      ctx.stroke();
      ctx.restore();
    }
    return canvas.toDataURL("image/jpeg", 0.8);
  } catch {
    return undefined;
  }
}
