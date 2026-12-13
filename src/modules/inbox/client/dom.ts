/** Small DOM helpers. Text is only ever set as text, never as markup. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  return e;
}

export function button(label: string, className: string, run: () => void): HTMLButtonElement {
  const b = el("button", className, label);
  b.type = "button";
  b.addEventListener("click", run);
  return b;
}

export const statusClass = (status: string) => `chip s-${status.toLowerCase().replace(/[^a-z]+/g, "-")}`;

export const closeIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"
  aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
