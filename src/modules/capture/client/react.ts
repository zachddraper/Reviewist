/**
 * What React's development build knows about an element: the smallest component it belongs
 * to, and where it and the components around it were written. Read-only; React isn't changed.
 */
import type { ComponentStep } from "../page-capture.ts";
import { limits } from "../page-capture.ts";

type DebugStack = { stack?: unknown } | null | undefined;
/** A component on the browser side. */
type Fiber = {
  tag: number;
  type?: unknown;
  alternate?: Fiber | null;
  _debugOwner?: Owner | null;
  _debugStack?: DebugStack;
  _debugSource?: { fileName?: unknown; lineNumber?: unknown; columnNumber?: unknown } | null;
};
/** A server component, as React describes it to the browser. */
type ComponentInfo = { name?: unknown; owner?: Owner | null; debugStack?: DebugStack };
type Owner = Fiber | ComponentInfo;

const isFiber = (o: Owner): o is Fiber => typeof (o as Fiber).tag === "number";

function fiberOf(el: Element): Fiber | undefined {
  for (const key of Object.keys(el)) {
    if (key.startsWith("__reactFiber$")) return (el as unknown as Record<string, Fiber>)[key];
  }
  return undefined;
}

function ownerOf(o: Owner): Owner | undefined {
  return (isFiber(o) ? o._debugOwner : o.owner) ?? undefined;
}

const same = (a: Owner, b: Owner) => a === b || (isFiber(a) && isFiber(b) && (a.alternate === b || b.alternate === a));

function typeName(type: unknown): string | undefined {
  if (typeof type === "function") {
    const f = type as { displayName?: unknown; name?: unknown };
    return typeof f.displayName === "string" ? f.displayName : typeof f.name === "string" && f.name ? f.name : undefined;
  }
  if (type && typeof type === "object") {
    const t = type as { displayName?: unknown; render?: unknown; type?: unknown };
    if (typeof t.displayName === "string") return t.displayName;
    return typeName(t.render) ?? typeName(t.type); // forwardRef, memo
  }
  return undefined;
}

function nameOf(o: Owner): string {
  const name = isFiber(o) ? typeName(o.type) : typeof o.name === "string" ? o.name : undefined;
  return (name || "Anonymous").slice(0, limits.componentName);
}

function whereWritten(o: Owner): Pick<ComponentStep, "stack" | "source"> {
  const debug = isFiber(o) ? o._debugStack : o.debugStack;
  if (debug && typeof debug.stack === "string") return { stack: debug.stack.slice(0, limits.stack) };
  if (isFiber(o) && o._debugSource && typeof o._debugSource.fileName === "string") {
    const s = o._debugSource;
    return { source: `${s.fileName}:${Number(s.lineNumber) || 0}:${Number(s.columnNumber) || 0}`.slice(0, 2048) };
  }
  return {};
}

/** Whether `el` was written inside component `o`, directly or through components it uses. */
function belongsTo(el: Element, o: Owner): boolean {
  const f = fiberOf(el);
  let cur: Owner | undefined = f ? ownerOf(f) : undefined;
  for (let i = 0; cur && i < 100; i++) {
    if (same(cur, o)) return true;
    cur = ownerOf(cur);
  }
  return false;
}

export type Inspected = {
  /** What to outline: the component's elements, or the item itself. */
  outline: Element[];
  /** The marked item, then each component around it. Empty without React's development data. */
  components: ComponentStep[];
};

/** The smallest component `el` belongs to, and where it was written. Always outlines something. */
export function inspect(el: Element): Inspected {
  let start: Element | null = el;
  while (start && !fiberOf(start)) start = start.parentElement;
  const fiber = start ? fiberOf(start) : undefined;
  const owner = fiber ? ownerOf(fiber) : undefined;
  if (!start || !fiber || !owner) return { outline: [el], components: [] };

  let root: Element = start;
  while (root.parentElement && root.parentElement !== document.documentElement && belongsTo(root.parentElement, owner)) {
    root = root.parentElement;
  }
  const outline = root.parentElement ? [...root.parentElement.children].filter((c) => c === root || belongsTo(c, owner)) : [root];

  return { outline, components: chain(owner, fiber) };
}

/** `owner`, where `written` sits inside it, then each component further out. */
function chain(owner: Owner, written: Owner): ComponentStep[] {
  const components: ComponentStep[] = [{ name: nameOf(owner), ...whereWritten(written) }];
  let cur: Owner = owner;
  for (let next = ownerOf(cur); next && components.length < limits.componentSteps; next = ownerOf(cur)) {
    components.push({ name: nameOf(next), ...whereWritten(cur) });
    cur = next;
  }
  return components;
}

/** The element's own React node, then the components it was written in, innermost first. */
function lineage(el: Element): Owner[] {
  let start: Element | null = el;
  while (start && !fiberOf(start)) start = start.parentElement;
  const fiber = start ? fiberOf(start) : undefined;
  const out: Owner[] = [];
  for (let cur: Owner | undefined = fiber; cur && out.length < 100; cur = ownerOf(cur)) out.push(cur);
  return out;
}

/**
 * For a box: the smallest component whose output holds every element the box touches.
 * `container` is the smallest element around them, used when React's data isn't there.
 */
export function inspectArea(elements: Element[], container: Element): Inspected {
  // A point between items hits their container, which says nothing about the items.
  const items = elements.filter((e) => !elements.some((f) => f !== e && e.contains(f)));
  const lists = items.map(lineage).filter((l) => l.length > 1);
  const first = lists[0];
  if (first) {
    for (let i = 1; i < first.length; i++) {
      const o = first[i] as Owner;
      if (lists.every((l) => l.some((x, j) => j >= 1 && same(x, o)))) {
        return { outline: [container], components: chain(o, first[i - 1] as Owner) };
      }
    }
  }
  return { outline: [container], components: [] };
}
