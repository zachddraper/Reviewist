/**
 * Click and tap capture: what a person points at on the page, and where. A click or tap picks
 * an item; dragging with a mouse, or holding and then dragging with a finger, boxes an area; a
 * plain swipe still scrolls the page and any part of it that scrolls on its own.
 *
 * Its own piece so the dev overlay's mark mode and the feedback package's point-at share it,
 * and a later tap-tracking feature can reuse it. Knows nothing about notes or reports.
 */
import type { PageCapture } from "../page-capture.ts";
import type { Box } from "./screenshot.ts";

/** How far a finger or mouse may move before a press becomes a drag. */
export const slop = 10;

/** What was pointed at: an item at a point, or a box drawn over an area. In window pixels. */
export type Pointed = { kind: "item"; x: number; y: number } | { kind: "box"; box: Box };

export type PointerOptions = {
  /** How long a finger holds before dragging boxes an area, in ms. */
  holdMs: number;
  /** The page's own elements to look through, such as the shield itself. */
  ignore: (node: Node) => boolean;
  /** Called while a box is dragged, to draw it. */
  drawing: (box: Box) => void;
  /** Called once a point or a box is chosen. */
  pointed: (p: Pointed) => void;
  /** While true, the page under the shield doesn't scroll, such as while a note is written. */
  still?: () => boolean;
  signal: AbortSignal;
};

/** The topmost element of the page at a point, looking through the ignored ones. */
export function elementAt(x: number, y: number, ignore: (node: Node) => boolean): Element | undefined {
  return document.elementsFromPoint(x, y).find((e) => !ignore(e) && e !== document.documentElement) ?? document.body ?? undefined;
}

/** The box around elements, in window pixels. Elements with no size are left out. */
export function boxAround(elements: Element[]): Box {
  let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
  for (const e of elements) {
    const rect = e.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) continue;
    l = Math.min(l, rect.left);
    t = Math.min(t, rect.top);
    r = Math.max(r, rect.right);
    b = Math.max(b, rect.bottom);
  }
  return l === Infinity ? { x: 0, y: 0, width: 0, height: 0 } : { x: l, y: t, width: r - l, height: b - t };
}

/** What a box touches, and the smallest element that holds all of it. */
export function areaAround(box: Box, ignore: (node: Node) => boolean): { common?: Element; found: Element[] } {
  const found: Element[] = [];
  for (let i = 0; i <= 4; i++) {
    for (let j = 0; j <= 4; j++) {
      const e = elementAt(box.x + (box.width * i) / 4, box.y + (box.height * j) / 4, ignore);
      if (e) found.push(e);
    }
  }
  let common = found[0];
  for (const e of found) while (common && !common.contains(e)) common = common.parentElement ?? undefined;
  return { common: common === document.documentElement ? document.body ?? undefined : common, found };
}

export const boxFrom = (a: { x: number; y: number }, x: number, y: number): Box => ({
  x: Math.min(a.x, x),
  y: Math.min(a.y, y),
  width: Math.abs(x - a.x),
  height: Math.abs(y - a.y),
});

/** The window's size as a mark keeps it, such as 390x844. */
export const viewportNow = () => `${Math.round(window.innerWidth)}x${Math.round(window.innerHeight)}`;

/**
 * A mark as notes and reports keep it: the box in page pixels, the window size it was made
 * on, and a selector for the marked element.
 */
export function markFor(kind: "item" | "box", box: Box, subject: Element | undefined, selectorOf: (e: Element) => string, viewport = viewportNow()): PageCapture["mark"] {
  const selector = subject ? selectorOf(subject).slice(0, 1000) : "";
  return {
    kind,
    x: box.x + window.scrollX,
    y: box.y + window.scrollY,
    width: box.width,
    height: box.height,
    viewport,
    ...(selector ? { selector } : {}),
  };
}

/**
 * Listens for pointing on shields: full-window elements laid over the page while pointing.
 * Make one per page, then `wire` each shield as it is made.
 */
export function pointer(options: PointerOptions): { wire(shield: HTMLElement): void } {
  const { holdMs, ignore, drawing, pointed, signal } = options;
  const still = options.still ?? (() => false);

  /** Scrolls a part of the page under the shield that scrolls on its own, if there is one. */
  const scrollUnder = (x: number, y: number, dx: number, dy: number): boolean => {
    for (let e: Element | null | undefined = elementAt(x, y, ignore); e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
      const s = getComputedStyle(e);
      const canY = dy !== 0 && /(auto|scroll|overlay)/.test(s.overflowY) && e.scrollHeight > e.clientHeight;
      const canX = dx !== 0 && /(auto|scroll|overlay)/.test(s.overflowX) && e.scrollWidth > e.clientWidth;
      if (canY || canX) {
        const before = [e.scrollLeft, e.scrollTop];
        e.scrollBy(dx, dy);
        if (e.scrollLeft !== before[0] || e.scrollTop !== before[1]) return true;
      }
    }
    return false;
  };

  // Mouse: click picks an item; click and drag boxes an area. The wheel scrolls.
  let down: { x: number; y: number; shield: HTMLElement } | undefined;
  let dragging = false;
  window.addEventListener("mousemove", (e) => {
    if (!down || !down.shield.isConnected) return;
    if (!dragging && Math.hypot(e.clientX - down.x, e.clientY - down.y) > slop / 2) dragging = true;
    if (dragging) drawing(boxFrom(down, e.clientX, e.clientY));
  }, { signal });
  window.addEventListener("mouseup", (e) => {
    if (!down || !down.shield.isConnected) return void (down = undefined);
    const start = down;
    down = undefined;
    if (dragging) pointed({ kind: "box", box: boxFrom(start, e.clientX, e.clientY) });
    else pointed({ kind: "item", x: start.x, y: start.y });
  }, { signal });

  function wire(s: HTMLElement) {
    s.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      down = { x: e.clientX, y: e.clientY, shield: s };
      dragging = false;
    });
    s.addEventListener("wheel", (e) => {
      if (still() || scrollUnder(e.clientX, e.clientY, e.deltaX, e.deltaY)) e.preventDefault();
    }, { passive: false });

    // Touch: tap picks an item; hold, then drag, boxes an area; a plain drag scrolls.
    let touch: { x: number; y: number; timer: number; held: boolean; moved: boolean; last?: { x: number; y: number } } | undefined;
    s.addEventListener("touchstart", (e) => {
      if (e.touches.length !== 1) {
        if (touch) clearTimeout(touch.timer);
        touch = undefined;
        return;
      }
      const t = e.touches[0] as Touch;
      const current = { x: t.clientX, y: t.clientY, timer: 0, held: false, moved: false };
      current.timer = window.setTimeout(() => {
        current.held = true;
        navigator.vibrate?.(10);
      }, holdMs);
      touch = current;
    }, { passive: true });
    s.addEventListener("touchmove", (e) => {
      if (still() && e.cancelable) e.preventDefault();
      if (!touch) return;
      const t = e.touches[0] as Touch;
      if (touch.held) {
        e.preventDefault();
        touch.last = { x: t.clientX, y: t.clientY };
        drawing(boxFrom(touch, t.clientX, t.clientY));
      } else if (Math.hypot(t.clientX - touch.x, t.clientY - touch.y) > slop) {
        clearTimeout(touch.timer);
        touch.moved = true;
      }
    }, { passive: false });
    const endTouch = (e: TouchEvent, cancelled: boolean) => {
      if (!touch) return;
      const t = touch;
      touch = undefined;
      clearTimeout(t.timer);
      if (cancelled || t.moved) return;
      if (e.cancelable) e.preventDefault(); // no click after the tap
      const box = t.last ? boxFrom(t, t.last.x, t.last.y) : undefined;
      if (box && box.width > slop && box.height > slop) pointed({ kind: "box", box });
      else pointed({ kind: "item", x: t.x, y: t.y });
    };
    s.addEventListener("touchend", (e) => endTouch(e, false), { passive: false });
    s.addEventListener("touchcancel", (e) => endTouch(e, true));
  }

  return { wire };
}

/** What `pointAt` gives back: the element pointed at, and the box to mark. */
export type PointResult = { kind: "item" | "box"; element: Element; box: Box };

/**
 * Lets the person point at part of the page once, with no other interface: a see-through
 * shield over the page and a red outline while a box is dragged. Resolves with what they
 * pointed at, or undefined if they pressed Escape or `signal` was aborted.
 */
export function pointAt(options: { holdMs?: number; signal?: AbortSignal; ignore?: (node: Node) => boolean } = {}): Promise<PointResult | undefined> {
  return new Promise((resolve) => {
    if (options.signal?.aborted) return resolve(undefined);
    const life = new AbortController();
    const shield = document.createElement("div");
    shield.setAttribute("data-reviewist-point", "");
    shield.setAttribute("style", "all: initial; position: fixed; inset: 0; z-index: 2147483646; cursor: crosshair; touch-action: pan-x pan-y; background: transparent;");
    const outline = document.createElement("div");
    outline.setAttribute("style", "position: fixed; display: none; border: 3px solid #e5484d; border-radius: 8px; pointer-events: none; box-sizing: border-box;");
    shield.append(outline);
    const mine = (n: Node) => n === shield || shield.contains(n) || !!options.ignore?.(n);
    const done = (result: PointResult | undefined) => {
      life.abort();
      shield.remove();
      resolve(result);
    };
    const p = pointer({
      holdMs: options.holdMs ?? 400,
      ignore: mine,
      signal: life.signal,
      drawing: (box) => Object.assign(outline.style, { display: "block", left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px` }),
      pointed: (pick) => {
        if (pick.kind === "item") {
          const element = elementAt(pick.x, pick.y, mine);
          return done(element ? { kind: "item", element, box: boxAround([element]) } : undefined);
        }
        const element = areaAround(pick.box, mine).common;
        done(element ? { kind: "box", element, box: pick.box } : undefined);
      },
    });
    p.wire(shield);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") done(undefined);
    }, { capture: true, signal: life.signal });
    options.signal?.addEventListener("abort", () => done(undefined), { signal: life.signal });
    document.documentElement.append(shield);
  });
}
