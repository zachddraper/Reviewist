/** A CSS selector that finds the marked item again, for "Show me". */

const plainId = /^[A-Za-z][\w-]*$/;

export function selectorOf(el: Element): string {
  const parts: string[] = [];
  let e: Element | null = el;
  while (e && parts.length < 12) {
    if (e === document.documentElement) {
      parts.unshift("html");
      break;
    }
    if (e.id && plainId.test(e.id) && document.querySelectorAll(`#${e.id}`).length === 1) {
      parts.unshift(`#${e.id}`);
      break;
    }
    const parent: Element | null = e.parentElement;
    const tag = e.localName;
    const twins = parent ? [...parent.children].filter((c) => c.localName === tag) : [];
    parts.unshift(twins.length > 1 ? `${tag}:nth-of-type(${twins.indexOf(e) + 1})` : tag);
    e = parent;
  }
  return parts.join(" > ");
}
