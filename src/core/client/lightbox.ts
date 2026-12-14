/**
 * A picture shown over everything, fitted to the screen, for Reviewist's own screenshots in the
 * page and in the inbox. Closes with ×, Escape, or a click or tap outside the picture. Browser only.
 */

const css = `
.rv-lightbox { position: fixed; inset: 0; z-index: 2147483647; background: rgba(0,0,0,.88); display: grid; place-items: center;
  padding: max(16px, env(safe-area-inset-top)) 16px max(16px, env(safe-area-inset-bottom)); box-sizing: border-box;
  font: 500 13px/20px system-ui, -apple-system, "Segoe UI", sans-serif; color: #fff; }
.rv-lightbox img { max-width: 100%; max-height: calc(100vh - 88px); max-height: calc(100dvh - 88px); object-fit: contain; border-radius: 8px;
  display: block; box-shadow: 0 16px 48px rgba(0,0,0,.5); background: #222; }
.rv-lightbox .rv-close { position: absolute; top: max(16px, env(safe-area-inset-top)); right: 16px; width: 44px; height: 44px; border: 0;
  border-radius: 22px; background: rgba(255,255,255,.14); color: #fff; font: 400 26px/44px system-ui, sans-serif; cursor: pointer; padding: 0; }
.rv-lightbox .rv-close:hover { background: rgba(255,255,255,.24); }
.rv-lightbox a { position: absolute; top: max(28px, calc(env(safe-area-inset-top) + 12px)); left: 16px; color: rgba(255,255,255,.8); text-decoration: none; }
.rv-lightbox a:hover { color: #fff; text-decoration: underline; }
`;

/** Shows `src` over the page, inside `root` (a shadow root or the document's body). Returns a function that closes it. */
export function showPicture(root: ShadowRoot | HTMLElement, src: string, alt: string): () => void {
  const box = document.createElement("div");
  box.className = "rv-lightbox";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-label", alt);
  const style = document.createElement("style");
  style.textContent = css;
  const img = document.createElement("img");
  img.src = src;
  img.alt = alt;
  const close = document.createElement("button");
  close.type = "button";
  close.className = "rv-close";
  close.textContent = "×";
  close.setAttribute("aria-label", "Close picture");
  const link = document.createElement("a");
  link.href = src;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.textContent = "Open in new tab";
  box.append(style, img, close, link);

  const before = document.activeElement as HTMLElement | null;
  const done = () => {
    box.remove();
    window.removeEventListener("keydown", onKey, true);
    before?.focus?.();
  };
  // Escape closes the picture only, not whatever it was opened from: the window hears it first.
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    e.stopImmediatePropagation();
    done();
  };
  box.addEventListener("click", (e) => {
    e.stopPropagation();
    if (e.target !== img && e.target !== link) done();
  });
  window.addEventListener("keydown", onKey, true);
  root.append(box);
  close.focus();
  return done;
}
