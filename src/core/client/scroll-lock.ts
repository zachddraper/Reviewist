/**
 * Browser only: a swipe on Reviewist's own panels and cards scrolls them, never the page behind
 * (the owner, 2026-12-14). Phone browsers pass a touch scroll on to the page when the part under
 * the finger can't scroll, or has reached its end; this stops that. Parts that `pass` names, such
 * as the marking shield, keep scrolling the page as before.
 */
export function keepScrollInside(host: HTMLElement, pass: (e: Element) => boolean, signal: AbortSignal): void {
  let last: { x: number; y: number } | undefined;
  // On the document, not the host: the host has no size, so a browser wouldn't wait for a listener on it.
  document.addEventListener("touchstart", (e) => {
    const t = e.touches[0];
    last = t && { x: t.clientX, y: t.clientY };
  }, { passive: true, capture: true, signal });
  document.addEventListener("touchmove", (e) => {
    const t = e.touches[0];
    if (!t || !last || e.touches.length > 1 || !e.composedPath().includes(host)) return;
    const dx = last.x - t.clientX;
    const dy = last.y - t.clientY;
    last = { x: t.clientX, y: t.clientY };
    const path = e.composedPath();
    if (path.some((p) => p instanceof Element && pass(p))) return;
    for (const p of path) {
      if (p === host) break;
      if (!(p instanceof HTMLElement)) continue;
      const s = getComputedStyle(p);
      const down = dy > 0 && p.scrollTop + p.clientHeight < p.scrollHeight - 1;
      const up = dy < 0 && p.scrollTop > 0;
      const right = dx > 0 && p.scrollLeft + p.clientWidth < p.scrollWidth - 1;
      const left = dx < 0 && p.scrollLeft > 0;
      if (/(auto|scroll)/.test(s.overflowY) && (down || up) && Math.abs(dy) >= Math.abs(dx)) return;
      if (/(auto|scroll)/.test(s.overflowX) && (right || left) && Math.abs(dx) > Math.abs(dy)) return;
    }
    if (e.cancelable) e.preventDefault();
  }, { passive: false, capture: true, signal });
}

