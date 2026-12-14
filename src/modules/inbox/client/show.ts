/**
 * Show me: the note's mark on the page it was made on, beside the original screenshot. The
 * mark follows the marked item when it can still be found, else it sits where it was.
 */
import { showPicture } from "../../../core/client/lightbox.ts";
import type { NoteView } from "../types.ts";
import { api } from "./api.ts";
import { button, el } from "./dom.ts";

type Box = { x: number; y: number; width: number; height: number };

/** The marked item, looked up by its selector, if it's on the page and visible. */
function find(selector: string | undefined): Element | undefined {
  if (!selector) return undefined;
  try {
    const e = document.querySelector(selector);
    const r = e?.getBoundingClientRect();
    return e && r && (r.width > 0 || r.height > 0) ? e : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The selector names the item that was tapped, but the mark outlined the component around it.
 * Of the item and the elements around it, take the one closest to the mark's size.
 */
function closestToMark(e: Element, mark: { width: number; height: number }): Element {
  let best = e;
  let bestScore = Infinity;
  for (let c: Element | null = e, i = 0; c && c !== document.body && c !== document.documentElement && i < 12; c = c.parentElement, i++) {
    const r = c.getBoundingClientRect();
    const score = Math.abs(r.width - mark.width) + Math.abs(r.height - mark.height);
    if (score < bestScore) [best, bestScore] = [c, score];
  }
  return bestScore <= 0.25 * (mark.width + mark.height) + 8 ? best : e;
}

export type Shown = { remove(): void };

/**
 * Draws the mark and the card. Waits up to a few seconds for the item to appear, since the
 * app may still be rendering. `onOpen` reopens the note in the list.
 */
export function showMark(root: ShadowRoot, note: NoteView, options: { onOpen(): void; onDone(): void }): Shown {
  const life = new AbortController();
  const layer = el("div", "show-layer");
  const ring = el("div", "show-mark");
  layer.append(ring);
  const card = el("div", "show-card");
  card.setAttribute("role", "dialog");
  card.setAttribute("aria-label", `Show me ${note.id}`);
  const title = el("div", "title", `${note.id} · ${note.title}`);
  const sub = el("div", "sub", "Finding the marked item…");
  card.append(title, sub);
  if (note.screenshot) {
    const img = el("img");
    img.src = api.screenshot(note.id);
    img.alt = `Screenshot of ${note.id} when it was saved`;
    img.addEventListener("click", () => showPicture(img.getRootNode() as ShadowRoot, img.src, img.alt));
    card.append(el("div", "sub", "When it was saved:"), img);
  }
  const done = () => {
    remove();
    options.onDone();
  };
  const actions = el("div", "buttons");
  actions.append(
    button("Open note", "", () => {
      remove();
      options.onOpen();
    }),
    button("Done", "primary", done),
  );
  card.append(actions);
  root.append(layer, card);

  const mark = note.mark;
  let item: Element | undefined;
  // An item is found again by its selector. A box was drawn freely, so it stays where it was.
  const box = (): Box | undefined => {
    if (item?.isConnected) {
      const r = item.getBoundingClientRect();
      return { x: r.left + window.scrollX, y: r.top + window.scrollY, width: r.width, height: r.height };
    }
    return mark ? { x: mark.x, y: mark.y, width: mark.width, height: mark.height } : undefined;
  };
  const draw = () => {
    const b = box();
    ring.style.display = b ? "" : "none";
    if (!b) return;
    Object.assign(ring.style, { left: `${b.x - 4}px`, top: `${b.y - 4}px`, width: `${b.width + 8}px`, height: `${b.height + 8}px` });
    const centre = b.x - window.scrollX + b.width / 2;
    card.classList.toggle("left", centre >= window.innerWidth / 2);
    card.classList.toggle("right", centre < window.innerWidth / 2);
  };
  const bringIntoView = () => {
    const b = box();
    if (!b) return;
    const cardTop = window.innerWidth <= 640 ? card.getBoundingClientRect().top : window.innerHeight;
    const room = Math.max(120, cardTop - 24);
    window.scrollTo({ top: Math.max(0, b.y - Math.max(16, (room - b.height) / 2)), behavior: "smooth" });
  };

  let frame = 0;
  const follow = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      draw();
    });
  };
  document.addEventListener("scroll", follow, { capture: true, passive: true, signal: life.signal });
  window.addEventListener("resize", follow, { signal: life.signal });
  // Capture: keys pressed inside the overlay never bubble out to the document.
  document.addEventListener("keydown", (e) => e.key === "Escape" && done(), { capture: true, signal: life.signal });

  const started = Date.now();
  const look = () => {
    if (life.signal.aborted) return;
    const found = mark?.kind === "item" ? find(mark.selector) : undefined;
    item = found && mark ? closestToMark(found, mark) : undefined;
    if (mark?.kind === "item" && !item && Date.now() - started < 3000) return void setTimeout(look, 150);
    if (!mark) sub.textContent = "This note has no mark to show.";
    else if (item || mark.kind === "box") sub.textContent = `Marked on ${note.device || mark.viewport || "another screen"}.`;
    else sub.textContent = "The marked item isn't on this page now. The outline shows where it was.";
    draw();
    bringIntoView();
  };
  look();

  function remove() {
    life.abort();
    cancelAnimationFrame(frame);
    layer.remove();
    card.remove();
  }
  return { remove };
}
