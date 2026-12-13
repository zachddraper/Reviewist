/** The marked item's HTML: trimmed, and without password fields. */

const maxLength = 8000;
const maxAttribute = 200;

const isPassword = (el: Element) =>
  el.localName === "input" &&
  ((el.getAttribute("type") ?? "").toLowerCase() === "password" || /(current|new)-password/i.test(el.getAttribute("autocomplete") ?? ""));

export function htmlOf(el: Element, skip: (el: Element) => boolean = () => false): string {
  if (isPassword(el)) return "";
  const clone = el.cloneNode(true) as Element;
  for (const e of [...clone.querySelectorAll("*")]) {
    if (isPassword(e) || skip(e)) e.remove();
    else if (e.localName === "script" || e.localName === "style") e.textContent = "";
  }
  for (const e of [clone, ...clone.querySelectorAll("*")]) {
    for (const a of [...e.attributes]) {
      if (a.value.length > maxAttribute) e.setAttribute(a.name, `${a.value.slice(0, maxAttribute)}…`);
    }
  }
  const html = clone.outerHTML.replace(/\s{2,}/g, " ");
  return html.length <= maxLength ? html : `${html.slice(0, maxLength)}\n<!-- trimmed: ${html.length - maxLength} more characters -->`;
}
