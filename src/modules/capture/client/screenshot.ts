/** A picture of what is on screen, with the mark drawn on it. */
import { domToCanvas } from "modern-screenshot";

export type Box = { x: number; y: number; width: number; height: number };

export type ScreenshotOptions = {
  /** Leaves out the page's own elements, such as Reviewist's or the report form. */
  skip?: (node: Node) => boolean;
  /**
   * Hides what was typed in text fields, text areas, drop-downs and editable text, so the
   * picture keeps the layout but not the words. On for live apps. Password fields are always
   * left blank, whatever this says.
   */
  hideText?: boolean;
};

function background(): string {
  for (const el of [document.body, document.documentElement]) {
    if (!el) continue;
    const c = getComputedStyle(el).backgroundColor;
    if (c && c !== "transparent" && !/rgba\(.*,\s*0\)$/.test(c)) return c;
  }
  return "#ffffff";
}

/** Inputs whose value isn't typed text, so they show as they are. */
const notText = new Set(["button", "submit", "reset", "checkbox", "radio", "range", "color", "image", "file", "hidden"]);

/** Clears typed text from one copied element, keeping its size. */
function hideTyped(node: Node, hideText: boolean): void {
  if (!(node instanceof Element)) return;
  const tag = node.tagName;
  if (tag === "INPUT") {
    const type = (node.getAttribute("type") ?? "text").toLowerCase();
    if (type === "password" || (hideText && !notText.has(type))) node.setAttribute("value", "");
    return;
  }
  if (!hideText) return;
  if (tag === "TEXTAREA") {
    node.textContent = "";
    node.setAttribute("value", "");
  } else if (tag === "SELECT" || (node.getAttribute("contenteditable") ?? "false") !== "false") {
    // The words stay in the copy but draw as nothing, so the layout doesn't move. Each copied
    // element carries its own color, so the parts inside are cleared too.
    for (const e of [node, ...node.querySelectorAll("*")]) {
      const style = (e as HTMLElement).style;
      style?.setProperty("color", "transparent", "important");
      style?.setProperty("-webkit-text-fill-color", "transparent", "important");
      style?.setProperty("text-shadow", "none", "important");
    }
  }
}

/**
 * The visible part of the page as a JPEG data address, with `box` (in window pixels) drawn
 * on it when there is one. Resolves undefined if the page can't be drawn.
 */
export async function screenshot(box: Box | undefined, options: ScreenshotOptions | ((node: Node) => boolean) = {}): Promise<string | undefined> {
  const { skip, hideText = false } = typeof options === "function" ? { skip: options } : options;
  const width = window.innerWidth;
  const height = window.innerHeight;
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  try {
    const canvas = await domToCanvas(document.documentElement, {
      width,
      height,
      scale,
      backgroundColor: background(),
      filter: (node) => !skip?.(node),
      onCloneEachNode: (cloned) => hideTyped(cloned, hideText),
      timeout: 8000,
      style: { transform: `translate(${-window.scrollX}px, ${-window.scrollY}px)`, transformOrigin: "0 0" },
    });
    const ctx = canvas.getContext("2d");
    if (ctx && box) {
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
