/**
 * The overlay in the page: the button, mark mode, long-press and right-click, and the note
 * sheet. It runs before the app's own code and lives in a shadow root, so the app's styles
 * and scripts and ours stay apart. Text from the page is only ever set as text, never as markup.
 */
import { type Box, describeDevice, htmlOf, inspect, inspectArea, type PageCapture, screenshot, selectorOf } from "../../capture/client.ts";
import { dropClosing, gap, grow, placePopover, shrink } from "../../../core/client/popover.ts";
import { keepScrollInside } from "../../../core/client/scroll-lock.ts";
import { type BadgeState, notesUi } from "../../inbox/client.ts";
import { errorAt, errorPopup, issuesPill, collectErrors, watchNewErrors } from "../../nextjs-errors/client.ts";
import type { PageError } from "../../capture/client.ts";
import { clientProfiles } from "../../setup/client.ts";
import { configGlobal, notesPath, type OverlayConfig, requestHeader, type UpdateNotice } from "../config.ts";
import { drop, keep, newClientId, type Outgoing, waiting } from "./outbox.ts";
import { checkIcon, closeIcon, rIcon, styles } from "./styles.ts";

declare global {
  interface Window {
    __reviewist?: { version: number; state(): string; reload?(): void };
    [configGlobal]?: Partial<OverlayConfig>;
    /** Left by an overlay that reloaded itself, for the new one to pick up. */
    __reviewistHandoff?: Handoff;
  }
}

/**
 * What an overlay passes to the newer one that replaces it: the mark and the note not yet
 * saved. Both run in the same page, so the mark's elements carry over as they are. Change the
 * format only by adding to it: an older overlay hands over to a newer one.
 */
type Handoff = {
  format: 1;
  state: "idle" | "marking" | "composing";
  target?: Target;
  text?: string;
  tags?: string[];
  /** The open note a new mark is being added to. */
  addTo?: string;
  /** Set when the overlay reloaded itself for a dev update, so the new one says so. */
  updated?: boolean;
};

const overlayPath = "/__reviewist/overlay.js";
const statusPath = "/__reviewist/status";

const tags = ["Bug", "Idea", "Confusing", "Wording"] as const;
/** How far a finger or mouse may move before a press becomes a drag. */
const slop = 10;

type Target = {
  kind: "item" | "box";
  /** Elements the mark follows. */
  anchor: Element[];
  /** For a box: its place relative to the first anchor when it was drawn. */
  offset?: Box;
  /** The element the note is about: the item, or the smallest one around the box. */
  subject: Element;
  inspected: ReturnType<typeof inspect>;
  /** The picture, taken as soon as the mark is made. */
  shot: Promise<string | undefined>;
  capturedAt: { viewport: string; box: Box };
  /** The error the mark is about: Next.js's Issues pill or error popup (step 6). */
  error?: PageError;
};

function boot(): void {
  if (window.__reviewist) return;
  const config: OverlayConfig = {
    app: "",
    appName: "",
    profile: "other",
    holdTime: 0.4,
    longPress: true,
    offerErrors: true,
    bundle: "",
    devUpdate: false,
    ...window[configGlobal],
  };
  // Everything this overlay listens to or repeats stops when it reloads itself.
  const life = new AbortController();
  const signal = life.signal;
  const timers: number[] = [];
  const every = (fn: () => void, ms: number) => void timers.push(window.setInterval(fn, ms));
  const holdMs = Math.max(100, config.holdTime * 1000);
  const profile = clientProfiles[config.profile] ?? {};
  const coarse = matchMedia("(pointer: coarse)").matches;
  const nextjs = config.profile === "nextjs";
  // Kept from before the app's own code runs, so its errors can go into a note.
  if (nextjs) collectErrors();

  // ---- Host, kept attached ----------------------------------------------------------------
  const host = document.createElement("reviewist-overlay");
  host.setAttribute("style", "all: initial; position: absolute; left: 0; top: 0; width: 0; height: 0; z-index: 2147483647; display: block;");
  const root = host.attachShadow({ mode: "open" });
  // Keys pressed in Reviewist stay in Reviewist. Outside the shadow root a key typed in our fields
  // looks like it came from the host element, not a text field, so the app's own shortcuts (such
  // as "/" for search) would take it. Our own document listeners use the capture phase and still run.
  for (const type of ["keydown", "keyup", "keypress"]) host.addEventListener(type, (e) => e.stopPropagation());
  // A swipe on Reviewist's panels scrolls them, not the app behind; the marking shield still scrolls the page.
  keepScrollInside(host, (e) => e.classList.contains("shield"), signal);
  const style = document.createElement("style");
  style.textContent = styles;
  const marks = el("div", "marks");
  const button = el("button", "button");
  button.type = "button";
  // The grey Notes pill comes out from under the button, away from the nearest screen edge.
  const pill = el("button", "notes-pill");
  pill.type = "button";
  pill.hidden = true;
  root.append(style, marks, pill, button);
  const isOurs = (n: Node | null | undefined) => !!n && (n === host || host.contains(n));

  // React can remove nodes it didn't render, and frameworks add their own overlays later, so
  // put ours back, last, whenever that happens.
  const attach = () => {
    const parent = document.documentElement;
    if (host.parentNode !== parent || parent.lastElementChild !== host) parent.appendChild(host);
  };
  attach();
  const watcher = new MutationObserver(attach);
  watcher.observe(document.documentElement, { childList: true });
  every(attach, 1000);

  // ---- State --------------------------------------------------------------------------------
  let state: "idle" | "marking" | "composing" = "idle";
  let target: Target | undefined;
  /** The note a new mark goes to, when Space was pressed with a note open; else a new note. */
  let addTo: string | undefined;
  let shield: HTMLElement | undefined;
  let hint: HTMLElement | undefined;
  let sheet: ReturnType<typeof makeSheet> | undefined;
  let markEl: HTMLElement | undefined;
  /** What the badge last showed; cleared to place the button again on the next frame. */
  let placedFor = "";
  window.__reviewist = { version: 1, state: () => state, reload: () => reloadOverlay() };

  // ---- Button ---------------------------------------------------------------------------------
  // A badge like the framework's: an R at rest, a pill with the notes made since the dev server
  // started, amber with a check while marking (pressing it stops), and a dot when a note changed.
  const count = el("span", "count");
  let badge: BadgeState = { session: 0, changed: false };
  /** Whether the notes list is open; set once the notes UI exists. */
  let notesOpen = () => false;
  /**
   * A status the pill shows at rest, out from the badge like Next.js's own: "Reviewist updated"
   * for a moment after a dev update, or that `reviewist dev` needs a restart.
   */
  let pillStatus: { text: string; tone: "done" | "warn"; until?: number } | undefined;
  const showingNotes = () => state !== "idle" || notesOpen();
  /** The Notes pill comes out while marking, and stays while the notes list is open. */
  const pillWanted = () => showingNotes() || !!pillStatus;
  const renderButton = () => {
    const on = state !== "idle";
    const n = badge.session;
    const glyph = el("span", "glyph");
    glyph.innerHTML = on ? checkIcon : rIcon;
    glyph.dataset.glyph = on ? "check" : "R";
    button.replaceChildren(glyph);
    button.classList.toggle("active", on);
    // At the top right: notes waiting on the device in red; else this session's notes in a small
    // circle, blue when one changed; else a dot when one changed.
    // While the Notes pill is out, the session's count is in the pill instead.
    if (count.textContent) button.append(count);
    else if (n && !showingNotes()) {
      const tally = el("span", badge.changed ? "tally changed" : "tally");
      tally.textContent = n > 99 ? "99+" : String(n);
      button.append(tally);
    } else if (badge.changed && !showingNotes()) button.append(el("span", "dot"));
    const about = [n ? `${n} note${n === 1 ? "" : "s"} this session` : "", badge.changed ? "a note changed" : ""].filter(Boolean).join(", ");
    button.setAttribute("aria-label", `Reviewist: ${on ? "stop marking" : "mark a problem"}${about ? ` (${about})` : ""}`);
    // "Notes" and this session's count, 0 included, in a slot for 3 digits: the pill is always
    // the size of Next.js's "1 Issue" badge.
    const status = showingNotes() ? undefined : pillStatus;
    pill.classList.toggle("status", !!status);
    if (status) {
      const dot = el("span", `tone ${status.tone}`);
      pill.replaceChildren(dot, status.text);
      pill.setAttribute("aria-label", status.text);
    } else {
      const num = el("span", badge.changed ? "n changed" : "n");
      num.textContent = n > 999 ? "999" : String(n);
      pill.replaceChildren("Notes", num);
      pill.setAttribute("aria-label", `Open notes (${n} this session)`);
    }
    const show = pillWanted();
    if (pill.hidden === show) {
      pill.hidden = !show;
      syncPill();
      if (show) emerge();
    }
  };
  renderButton();
  // One press turns marking on or off; two quick presses (a double-click, or a double-tap on a
  // phone, which sends no dblclick) open the notes list from the button, like Next.js's menu. The
  // first press has already toggled marking; opening the list stops it again.
  let lastPress = -Infinity;
  // Anything pressed in between, such as Cancel on the note sheet, makes the next press a new one.
  document.addEventListener("pointerdown", (e) => {
    if (!e.composedPath().includes(button)) lastPress = -Infinity;
  }, { capture: true, signal });
  button.addEventListener("click", (e) => {
    e.stopPropagation();
    const now = performance.now();
    if (now - lastPress < 350) {
      lastPress = -Infinity;
      return openNotes();
    }
    lastPress = now;
    // With a note open in the list, the mark is added to that note, as Space does (the owner, 2026-12-14).
    if (state === "idle") startMarking(notes.isOpen() ? notes.openNoteId() : undefined);
    else stopAll();
  });

  // The button matches the framework's badge in size and stacks above it, or below it when the
  // badge is at the top. While the badge's menu is open it pivots around the badge to sit level
  // with it, beside it, keeping the same gap to the badge. Without a badge it uses its own corner.
  /**
   * Where the badge is held, read from the badge's own fixed box: the screen edges its style
   * names and how far from them, and its size. The button is then held from the same edges, so
   * the browser moves both together; nothing is measured while the page scrolls, when an
   * iPhone's measurements shift as Safari's bars shrink. Undefined while the badge is being
   * dragged or its box can't be read; the button then follows its measured position instead.
   */
  let fixedBox: HTMLElement | undefined;
  const cornerOf = (badge: Element | null | undefined) => {
    if (!badge) return undefined;
    if (!fixedBox?.isConnected || !fixedBox.contains(badge)) {
      fixedBox = undefined;
      for (let e: Element | null = badge; e; e = e.parentElement ?? ((e.getRootNode() as ShadowRoot).host ?? null)) {
        if (getComputedStyle(e).position === "fixed") {
          if (e instanceof HTMLElement) fixedBox = e;
          break;
        }
      }
    }
    const box = fixedBox;
    if (!box) return undefined;
    const st = box.style;
    const px = (v: string) => (/^-?\d+(\.\d+)?px$/.test(v.trim()) ? parseFloat(v) : undefined);
    // A badge being dragged is moved with a transform on its box or inside it.
    let moving = false;
    for (let e: Element | null = badge; e && !moving; e = e === box ? null : e.parentElement ?? ((e.getRootNode() as ShadowRoot).host ?? null)) {
      const cs = getComputedStyle(e);
      moving = cs.transform !== "none" || (cs.translate !== "none" && cs.translate !== "");
    }
    const v = px(st.top) !== undefined ? "top" : px(st.bottom) !== undefined ? "bottom" : undefined;
    const h = px(st.left) !== undefined ? "left" : px(st.right) !== undefined ? "right" : undefined;
    if (moving) return "moving" as const;
    if (!v || !h || box.offsetHeight === 0) return undefined;
    return { v, y: px(st[v]) as number, h, x: px(st[h]) as number, width: box.offsetWidth, height: box.offsetHeight, key: `${st.cssText}|${box.offsetWidth}x${box.offsetHeight}` } as const;
  };
  /**
   * While the badge is dragged the button follows it like a train car: along the exact path the
   * badge took, the docked distance behind it, so a circle drawn with the badge is traced again
   * a moment later. Its speed along the path grows with how far behind it is. When the badge is
   * let go, the button heads straight for its place beside the corner the badge is snapping to,
   * easing the same way, and settles there as the badge docks. Undefined when docked.
   */
  type TrailPoint = { x: number; y: number; s: number; t: number };
  let train: { trail: TrailPoint[]; at: number; s: number; size: number; pos: { x: number; y: number }; home?: { x: number; y: number } } | undefined;
  /** The badge's corner and distances the last time it was docked, to predict where it docks next. */
  let lastCorner: { x: number; y: number; width: number; height: number } = { x: 20, y: 20, width: 36, height: 36 };
  /**
   * Where the button ends up once the badge, just let go, has snapped to a corner: the corner
   * nearest to where the badge is heading, at the same distances from the edges as before.
   */
  const predictHome = () => {
    const t = (train as NonNullable<typeof train>).trail;
    const last = t[t.length - 1] as TrailPoint;
    const old = t.find((p) => last.t - p.t <= 100) ?? last;
    const dt = Math.max(1, last.t - old.t) / 1000;
    const ahead = { x: last.x + ((last.x - old.x) / dt) * 0.2, y: last.y + ((last.y - old.y) / dt) * 0.2 };
    const c = lastCorner;
    const size = (train as NonNullable<typeof train>).size;
    const along = c.y + c.height + gap;
    const across = c.x + (c.height - size) / 2;
    const width = button.getBoundingClientRect().width;
    return {
      x: ahead.x < window.innerWidth / 2 ? across : window.innerWidth - across - width,
      y: ahead.y < window.innerHeight / 2 ? along : window.innerHeight - along - size,
    };
  };
  window.addEventListener("pointerup", () => {
    if (train && !train.home) train.home = predictHome();
  }, { capture: true, signal });
  const trainTo = (s: number) => {
    const t = (train as NonNullable<typeof train>).trail;
    let k = 1;
    while (k < t.length - 1 && (t[k] as { s: number }).s < s) k++;
    const a = t[k - 1] as { x: number; y: number; s: number };
    const b = (t[k] ?? a) as { x: number; y: number; s: number };
    const f = b.s > a.s ? Math.max(0, Math.min(1, (s - a.s) / (b.s - a.s))) : 1;
    return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f };
  };
  /** Moves the button along the badge's path. Returns whether it has caught up. */
  const followBadge = (badge: DOMRect, now: number, docked: boolean) => {
    const size = Math.round(Math.max(28, Math.min(56, badge.height)));
    const centre = { x: badge.left + badge.width / 2, y: badge.top + badge.height / 2 };
    if (!train) {
      const b = button.getBoundingClientRect();
      train = { trail: [{ x: b.left + b.width / 2, y: b.top + b.height / 2, s: 0, t: now }], at: now, s: 0, size, pos: { x: b.left, y: b.top } };
    }
    const dt = Math.min(0.05, (now - train.at) / 1000);
    train.at = now;
    const st = button.style;
    const ease = 1 - Math.exp(-dt / 0.14);
    if (train.home) {
      // Let go: straight for its place beside the corner the badge is snapping to.
      train.pos.x += (train.home.x - train.pos.x) * ease;
      train.pos.y += (train.home.y - train.pos.y) * ease;
      st.left = `${train.pos.x}px`;
      st.top = `${train.pos.y}px`;
      placeBanner();
      return docked;
    }
    const t = train.trail;
    const last = t[t.length - 1] as TrailPoint;
    const moved = Math.hypot(centre.x - last.x, centre.y - last.y);
    if (moved > 0.5) t.push({ ...centre, s: last.s + moved, t: now });
    const end = (t[t.length - 1] as { s: number }).s;
    // The docked distance between centres, kept along the path.
    const behind = Math.max(0, end - (badge.height / 2 + gap + size / 2));
    // Its speed is set by how far behind it is: fast when far, slowing as it closes on its place
    // behind the badge, so it trails it a moment. Being proportional, it lags by the same share
    // of a move on a phone as on a PC.
    if (train.s < behind) train.s = Math.min(behind, train.s + (behind - train.s) * ease);
    // The path behind the button is no longer needed, except the last moments, for the speed.
    while (t.length > 2 && (t[1] as TrailPoint).s < train.s && now - (t[1] as TrailPoint).t > 150) t.shift();
    const at = trainTo(train.s);
    const b = button.getBoundingClientRect();
    button.classList.add("following");
    st.height = st.minWidth = `${size}px`;
    st.width = `${size}px`;
    st.right = st.bottom = "";
    train.pos = { x: at.x - b.width / 2, y: at.y - size / 2 };
    st.left = `${train.pos.x}px`;
    st.top = `${train.pos.y}px`;
    placeBanner();
    return docked && train.s >= behind - 0.5;
  };
  /** Slides the button from where it is into the place `place` gives it. */
  const dock = () => {
    const from = button.getBoundingClientRect();
    train = undefined;
    button.classList.remove("following");
    place();
    const to = button.getBoundingClientRect();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    for (const e of [button, pill]) {
      e.animate([{ translate: `${from.left - to.left}px ${from.top - to.top}px` }, { translate: "0 0" }], {
        duration: 260,
        easing: "cubic-bezier(0.23,0.88,0.26,0.92)",
      });
    }
  };
  const menuOpen = () => {
    const m = profile.menu?.();
    return m instanceof HTMLElement ? m.offsetHeight > 0 : !!m && m.getBoundingClientRect().height > 0;
  };

  const place = () => {
    const s = button.style;
    const badgeEl = profile.badge?.();
    const found = cornerOf(badgeEl);
    const corner = found === "moving" ? undefined : found;
    if (corner) {
      // Held from the badge's own edges: stacked away from its edge with the gap, lined up with
      // its end by the side edge; while its menu is open, level with it and beside it.
      const size = Math.round(Math.max(28, Math.min(56, corner.height)));
      const pivot = menuOpen();
      const along = pivot ? corner.y + (corner.height - size) / 2 : corner.y + corner.height + gap;
      const across = pivot ? corner.x + corner.width + gap : corner.x + (corner.height - size) / 2;
      const other = { top: "bottom", bottom: "top", left: "right", right: "left" } as const;
      s.height = s.minWidth = `${size}px`;
      s.width = `${size}px`;
      s[other[corner.v]] = "";
      s[corner.v] = `${along}px`;
      s[other[corner.h]] = "";
      s[corner.h] = `${across}px`;
      placeBanner();
      return;
    }
    const whole = badgeEl?.getBoundingClientRect();
    if (whole && whole.width > 0 && whole.height > 0) {
      // A square as tall as the badge, on its side by the screen's edge. When the badge widens
      // into a pill, such as Next.js's "1 Issue", it grows away from that edge and the button stays.
      const leftSide = whole.left + whole.width / 2 < window.innerWidth / 2;
      const centre = leftSide ? whole.left + whole.height / 2 : whole.right - whole.height / 2;
      const badge = { left: centre - whole.height / 2, right: centre + whole.height / 2, top: whole.top, bottom: whole.bottom, width: whole.height, height: whole.height };
      const size = Math.round(Math.max(28, Math.min(56, badge.height)));
      const atBottom = badge.top + badge.height / 2 > window.innerHeight / 2;
      let top = atBottom ? badge.top - gap - size : badge.bottom + gap;
      let left = centre - size / 2;
      const menu = profile.menu?.()?.getBoundingClientRect();
      if (menu && menu.width > 0 && menu.height > 0 && top < menu.bottom && top + size > menu.top) {
        // Pivot around the badge: level with it, on the side away from the screen's edge,
        // keeping the same gap to the badge (all of it, if it has widened into a pill).
        top = badge.top + badge.height / 2 - size / 2;
        left = leftSide ? whole.right + gap : whole.left - gap - size;
      }
      // Held from the nearest side edge, so the Notes pill can grow away from it.
      s.height = s.minWidth = `${size}px`;
      s.width = `${size}px`;
      s.bottom = "";
      s.top = `${Math.max(gap, Math.min(window.innerHeight - size - gap, top))}px`;
      left = Math.max(gap, Math.min(window.innerWidth - size - gap, left));
      if (!leftSide) {
        s.left = "";
        s.right = `${window.innerWidth - left - size}px`;
      } else {
        s.right = "";
        s.left = `${left}px`;
      }
    } else {
      s.top = s.left = s.height = s.minWidth = "";
      s.width = "";
      s.right = "max(16px, env(safe-area-inset-right))";
      s.bottom = "max(16px, env(safe-area-inset-bottom))";
    }
    placeBanner();
  };

  // ---- Status: dev server and Reviewist itself ----------------------------------------------
  // Messages stack above the button: the dev server's state, then any Reviewist update.
  const stack = el("div", "stack");
  root.append(stack);
  let banner: HTMLElement | undefined;
  const showBanner = (text: string | undefined) => {
    if (!text) return void (banner?.remove(), (banner = undefined));
    if (!banner) {
      banner = el("div", "banner");
      banner.setAttribute("role", "status");
      stack.prepend(banner);
    }
    banner.textContent = text;
    placeBanner();
  };
  /**
   * Whether Reviewist's controls open sideways: when the button is in the top half of the
   * window, such as below a Next.js badge at the top, there's no room above it.
   */
  const sideways = (b: DOMRect = button.getBoundingClientRect()) => b.top + b.height / 2 < window.innerHeight / 2;

  /** Where a popover's top is once placed, ignoring the grow and shrink animation's scale. */
  const layoutTop = (e: HTMLElement) =>
    e.style.top && e.style.top !== "auto" ? parseFloat(e.style.top) : window.innerHeight - parseFloat(e.style.bottom || "0") - e.offsetHeight;

  /**
   * Holds the Notes pill from the same edges as the button, so the browser moves both together,
   * with the button's end under the button and the rest toward the middle of the screen.
   */
  function syncPill() {
    if (pill.hidden) return;
    const s = button.style;
    const p = pill.style;
    const size = parseFloat(s.height) || 36;
    const toLeft = s.right ? true : s.left ? parseFloat(s.left) + size / 2 >= window.innerWidth / 2 : true;
    p.height = `${size}px`;
    p.setProperty("--under", `${size}px`);
    p.top = s.top;
    p.bottom = s.bottom;
    if (toLeft) {
      p.left = "";
      p.right = s.right || `${window.innerWidth - parseFloat(s.left) - size}px`;
    } else {
      p.right = "";
      p.left = s.left;
    }
    pill.classList.toggle("to-right", !toLeft);
    pill.classList.toggle("following", button.classList.contains("following"));
  }
  /** The pill slides out from under the button. */
  function emerge() {
    if (pill.hidden || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const under = `calc(100% - ${pill.style.height || "36px"})`;
    const from = pill.classList.contains("to-right") ? `inset(0 ${under} 0 0 round 9999px)` : `inset(0 0 0 ${under} round 9999px)`;
    pill.animate([{ clipPath: from }, { clipPath: "inset(0 0 0 0 round 9999px)" }], {
      duration: 260,
      easing: "cubic-bezier(0.23,0.88,0.26,0.92)",
    });
  }

  function placeBanner() {
    syncPill();
    const b = button.getBoundingClientRect();
    const leftSide = b.left + b.width / 2 < window.innerWidth / 2;
    stack.classList.toggle("left", leftSide);
    stack.classList.toggle("down", sideways(b));
    if (sideways(b)) {
      // Beside the button, toward the middle of the screen, level with its top.
      stack.style.bottom = "";
      stack.style.top = `${b.top}px`;
      stack.style.left = leftSide ? `${b.right + gap}px` : "";
      stack.style.right = leftSide ? "" : `${window.innerWidth - b.left + gap}px`;
      return;
    }
    // Above the note sheet while it's open, so a reload offer can be seen and clicked.
    const top = sheet ? Math.min(b.top, layoutTop(sheet.form)) : b.top;
    stack.style.top = "";
    stack.style.bottom = `${window.innerHeight - top + gap}px`;
    stack.style.left = leftSide ? `${Math.max(12, b.left)}px` : "";
    stack.style.right = leftSide ? "" : `${Math.max(12, window.innerWidth - b.right)}px`;
  }

  // Dev auto-update (decision 0006): offer to reload the overlay when a newer one is served, or
  // say that `reviewist dev` needs a restart. A message closed here stays closed in this tab.
  let notice: HTMLElement | undefined;
  const dismissedKey = "reviewist.dismissed";
  const dismissed = () => {
    try {
      return sessionStorage.getItem(dismissedKey) ?? "";
    } catch {
      return "";
    }
  };
  const showNotice = (text: string | undefined) => {
    if (!text || dismissed() === text) return void (notice?.remove(), (notice = undefined));
    if (notice?.dataset.text === text) return;
    notice?.remove();
    notice = el("div", "notice info");
    notice.setAttribute("role", "status");
    notice.dataset.text = text;
    const words = el("span");
    words.textContent = text;
    const close = el("button", "close");
    close.type = "button";
    close.setAttribute("aria-label", "Close");
    close.innerHTML = closeIcon;
    close.addEventListener("click", () => {
      try {
        sessionStorage.setItem(dismissedKey, text);
      } catch {
        // No storage: it comes back on the next page.
      }
      showNotice(undefined);
    });
    notice.append(words, close);
    stack.append(notice);
    placeBanner();
  };
  const restartText = "Restart reviewist dev";
  /** Shows a status in the pill; `seconds` makes it go by itself. */
  const setPillStatus = (next: typeof pillStatus) => {
    if (next?.text === pillStatus?.text && next?.tone === pillStatus?.tone) return;
    pillStatus = next;
    renderButton();
    if (next?.until) setTimeout(() => {
      if (pillStatus === next) setPillStatus(undefined);
    }, next.until - Date.now());
  };
  /**
   * Dev auto-update (decision 0009): a newer overlay is swapped in by itself, once nothing is
   * being written or read, and then says so from the badge. A change to `reviewist dev`'s own
   * part needs a restart by hand; the rest of its server restarts by itself (decision 0013).
   */
  const showUpdate = (u: UpdateNotice | undefined) => {
    // After a release is installed too (decision 0013), if `reviewist dev`'s own part changed.
    if (u?.restart) {
      if (dismissed() !== restartText) setPillStatus({ text: restartText, tone: "warn" });
      if (!config.devUpdate) return;
    }
    if (!config.devUpdate || !u) {
      if (pillStatus?.tone === "warn") setPillStatus(undefined);
      return showNotice(undefined);
    }
    showNotice(u.state === "stopped" ? `Reviewist couldn't update: ${u.message ?? "unknown reason"}` : undefined);
    if (u.restart) return;
    if (pillStatus?.tone === "warn") setPillStatus(undefined);
    const busy = state === "composing" || notesOpen() || pressing;
    if (!u.bundle || !config.bundle || u.bundle === config.bundle || busy) return;
    // Once per new bundle: if the overlay served is still not that one, don't reload in a loop.
    const triedKey = "reviewist.reloadedFor";
    try {
      if (sessionStorage.getItem(triedKey) === u.bundle) return;
      sessionStorage.setItem(triedKey, u.bundle);
    } catch {
      return;
    }
    reloadOverlay(true);
  };
  /** Presses in progress, so a reload never cuts a drag or a long press short. */
  let pressing = false;
  document.addEventListener("pointerdown", () => (pressing = true), { capture: true, signal });
  for (const end of ["pointerup", "pointercancel"] as const) document.addEventListener(end, () => (pressing = false), { capture: true, signal });
  window.addEventListener("blur", () => (pressing = false), { signal });

  const checkStatus = async () => {
    if (document.visibilityState !== "visible") return;
    try {
      const r = await fetch(statusPath, { cache: "no-store" });
      const s = (await r.json()) as { devServer?: string; update?: UpdateNotice };
      showBanner(s.devServer === "down" ? "The app's dev server has stopped. You can still save notes." : undefined);
      showUpdate(s.update);
      void flush();
      void notes.badge();
    } catch {
      showBanner("Reviewist can't be reached. Notes you save wait on this device.");
    }
  };

  // ---- Reloading Reviewist only ---------------------------------------------------------------
  /** Removes this overlay and loads the newest one, handing over any note not yet saved. */
  function reloadOverlay(updated = false) {
    const handoff: Handoff = {
      format: 1,
      state,
      target,
      text: sheet?.text.value,
      tags: sheet?.chosen(),
      ...(addTo ? { addTo } : {}),
      ...(updated ? { updated: true } : {}),
    };
    life.abort();
    for (const t of timers) clearInterval(t);
    watcher.disconnect();
    clearTimeout(toastTimer);
    host.remove();
    releaseSelection();
    window.__reviewistHandoff = handoff;
    delete window.__reviewist;
    const script = document.createElement("script");
    script.src = `${overlayPath}?reload=${Date.now()}`;
    // If the new overlay can't be loaded, this one starts again with the note.
    script.onerror = () => boot();
    script.onload = () => script.remove();
    (document.head ?? document.documentElement).append(script);
  }

  // ---- Outbox ---------------------------------------------------------------------------------
  const updateCount = async () => {
    const n = (await waiting()).length;
    count.textContent = n ? String(n) : "";
    button.title = n ? `${n} note${n === 1 ? "" : "s"} waiting to be sent` : "";
    renderButton();
    void notes.badge();
  };

  type Sent = { ok: true; id: string } | { ok: false; retry: boolean; error: string };
  const send = async (item: Outgoing): Promise<Sent> => {
    try {
      const r = await fetch(notesPath, {
        method: "POST",
        headers: { "content-type": "application/json", [requestHeader]: "1" },
        body: JSON.stringify(item.body),
      });
      const body = (await r.json().catch(() => ({}))) as { id?: string; error?: string };
      if (r.ok && body.id) {
        await drop(item.clientId);
        return { ok: true, id: body.id };
      }
      // A note the PC refuses won't be accepted later either.
      const retry = r.status >= 500 || r.status === 403;
      if (!retry) await drop(item.clientId);
      return { ok: false, retry, error: body.error ?? `Reviewist answered ${r.status}.` };
    } catch {
      return { ok: false, retry: true, error: "Reviewist can't be reached." };
    }
  };

  let flushing = false;
  async function flush(): Promise<void> {
    if (flushing) return;
    flushing = true;
    try {
      for (const item of await waiting()) {
        const r = await send(item);
        if (r.ok) toast(`Sent ${r.id}, saved earlier on this device.`);
        else if (r.retry) break;
      }
    } finally {
      flushing = false;
      await updateCount();
    }
  }

  // ---- Toast ----------------------------------------------------------------------------------
  let toastEl: HTMLElement | undefined;
  let toastTimer = 0;
  function toast(text: string) {
    toastEl?.remove();
    toastEl = el("div", "toast");
    toastEl.setAttribute("role", "status");
    toastEl.textContent = text;
    root.append(toastEl);
    clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl?.remove(), 3500);
  }

  // ---- Notes: this app's open notes, and Show me (inbox module) ---------------------------------
  const notes = notesUi(root, {
    app: config.app,
    appName: config.appName || config.app,
    toast,
    onBadge: (b) => {
      if (b.session === badge.session && b.changed === badge.changed) return;
      badge = b;
      renderButton();
    },
  });
  // The notes list and the note sheet open on Reviewist's button the way Next.js's menu opens on
  // its badge: the same gap, lined up with the button's outer edge.
  notesOpen = () => notes.isOpen();
  const openNotes = (id?: string) => {
    // From the button and its pill together, which stay out while the list is open.
    const b = button.getBoundingClientRect();
    const p = pill.hidden ? b : pill.getBoundingClientRect();
    const left = Math.min(b.left, p.left);
    const right = Math.max(b.right, p.right);
    const from = new DOMRect(left, b.top, right - left, b.height);
    stopAll();
    closeMenu();
    notes.open(from, id);
    renderButton();
  };
  pill.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!pill.classList.contains("status")) {
      // Notes again while the list is open closes it.
      if (notesOpen()) {
        notes.close();
        return renderButton();
      }
      return openNotes();
    }
    // A restart reminder hides for this tab when pressed; "updated" goes by itself.
    if (pillStatus?.tone === "warn") {
      try {
        sessionStorage.setItem(dismissedKey, pillStatus.text);
      } catch {
        // No storage: it comes back on the next page.
      }
    }
    pillStatus = undefined;
    renderButton();
  });

  // ---- Picking --------------------------------------------------------------------------------
  /** The app's element at a point in the window, looking through Reviewist's own. */
  const elementAt = (x: number, y: number): Element | undefined =>
    document.elementsFromPoint(x, y).find((e) => !isOurs(e) && e !== document.documentElement) ??
    document.body ??
    undefined;

  const union = (els: Element[]): Box => {
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const e of els) {
      const rect = e.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      l = Math.min(l, rect.left);
      t = Math.min(t, rect.top);
      r = Math.max(r, rect.right);
      b = Math.max(b, rect.bottom);
    }
    return l === Infinity ? { x: 0, y: 0, width: 0, height: 0 } : { x: l, y: t, width: r - l, height: b - t };
  };

  /** Where the mark is now, in window pixels. */
  const markBox = (t: Target): Box => {
    if (t.kind === "box" && t.offset && t.anchor[0]) {
      const a = t.anchor[0].getBoundingClientRect();
      return { x: a.left + t.offset.x, y: a.top + t.offset.y, width: t.offset.width, height: t.offset.height };
    }
    return union(t.anchor);
  };

  const drawMark = (box: Box, drawing = false) => {
    markEl ??= el("div", "mark");
    markEl.classList.toggle("drawing", drawing);
    if (!markEl.isConnected) marks.append(markEl);
    Object.assign(markEl.style, {
      left: `${box.x + window.scrollX - 3}px`,
      top: `${box.y + window.scrollY - 3}px`,
      width: `${box.width + 6}px`,
      height: `${box.height + 6}px`,
      opacity: "1",
    });
  };
  const clearMark = () => {
    markEl?.remove();
    markEl = undefined;
  };

  // A mark stays on what was marked: it moves with the page and with any part that scrolls.
  let frame = 0;
  const follow = () => {
    if (!target || frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (target) drawMark(markBox(target));
    });
  };
  document.addEventListener("scroll", follow, { capture: true, passive: true, signal });
  window.addEventListener("resize", follow, { signal });

  /** The smallest element that holds everything a box touches. */
  const around = (box: Box): { common?: Element; found: Element[] } => {
    const found: Element[] = [];
    for (let i = 0; i <= 4; i++) {
      for (let j = 0; j <= 4; j++) {
        const e = elementAt(box.x + (box.width * i) / 4, box.y + (box.height * j) / 4);
        if (e) found.push(e);
      }
    }
    let common = found[0];
    for (const e of found) while (common && !common.contains(e)) common = common.parentElement ?? undefined;
    return { common: common === document.documentElement ? document.body ?? undefined : common, found };
  };

  const capture = (t: Omit<Target, "shot" | "capturedAt">): Target => {
    const box = markBox(t as Target);
    return {
      ...t,
      shot: screenshot(box, (n) => isOurs(n)),
      capturedAt: { viewport: `${Math.round(window.innerWidth)}x${Math.round(window.innerHeight)}`, box },
    };
  };

  /** Marks Next.js's Issues pill or error popup, with the error it shows. */
  const markError = (element: Element, error: PageError | undefined) =>
    setTarget(capture({ kind: "item", anchor: [element], subject: element, inspected: { outline: [element], components: [] }, ...(error ? { error } : {}) }));

  const markItem = (x: number, y: number) => {
    const subject = elementAt(x, y);
    if (!subject) return;
    if (nextjs && subject.localName === "nextjs-portal") {
      const hit = errorAt(x, y);
      if (hit) return markError(hit.element, hit.error);
    }
    const inspected = inspect(subject);
    setTarget(capture({ kind: "item", anchor: inspected.outline, subject, inspected }));
  };

  const markBoxArea = (box: Box) => {
    const { common: subject, found } = around(box);
    if (!subject) return;
    const a = subject.getBoundingClientRect();
    setTarget(
      capture({
        kind: "box",
        anchor: [subject],
        offset: { x: box.x - a.left, y: box.y - a.top, width: box.width, height: box.height },
        subject,
        inspected: inspectArea(found, subject),
      }),
    );
  };

  function setTarget(t: Target) {
    target = t;
    drawMark(markBox(t));
    compose();
  }

  // ---- Mark mode ------------------------------------------------------------------------------
  function showShield() {
    if (shield) return;
    shield = el("div", "shield");
    root.insertBefore(shield, pill);
    wireShield(shield);
  }

  function startMarking(to?: string) {
    notes.close();
    addTo = to;
    state = "marking";
    showShield();
    hint = el("div", "hint");
    hint.textContent = (to ? `Adding to ${to}. ` : "") + (coarse
      ? "Tap an item, or hold and then drag to box an area."
      : "Click an item, or drag to box an area. Esc to stop.");
    root.append(hint);
    renderButton();
  }

  function stopAll() {
    state = "idle";
    target = undefined;
    addTo = undefined;
    shield?.remove();
    shield = undefined;
    hint?.remove();
    hint = undefined;
    if (sheet) shrink(sheet.form);
    sheet = undefined;
    clearMark();
    renderButton();
  }

  /** Scrolls a part of the page under the shield that scrolls on its own, if there is one. */
  const scrollUnder = (x: number, y: number, dx: number, dy: number): boolean => {
    for (let e: Element | null | undefined = elementAt(x, y); e && e !== document.body && e !== document.documentElement; e = e.parentElement) {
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
  let down: { x: number; y: number } | undefined;
  let dragging = false;
  const boxFrom = (a: { x: number; y: number }, x: number, y: number): Box => ({
    x: Math.min(a.x, x),
    y: Math.min(a.y, y),
    width: Math.abs(x - a.x),
    height: Math.abs(y - a.y),
  });
  window.addEventListener("mousemove", (e) => {
    if (!down || !shield) return;
    if (!dragging && Math.hypot(e.clientX - down.x, e.clientY - down.y) > slop / 2) dragging = true;
    if (dragging) drawMark(boxFrom(down, e.clientX, e.clientY), true);
  }, { signal });
  window.addEventListener("mouseup", (e) => {
    if (!down || !shield) return;
    const start = down;
    down = undefined;
    if (dragging) markBoxArea(boxFrom(start, e.clientX, e.clientY));
    else markItem(start.x, start.y);
  }, { signal });

  function wireShield(s: HTMLElement) {
    s.addEventListener("mousedown", (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      down = { x: e.clientX, y: e.clientY };
      dragging = false;
    });
    s.addEventListener("wheel", (e) => {
      if (scrollUnder(e.clientX, e.clientY, e.deltaX, e.deltaY)) e.preventDefault();
    }, { passive: false });

    // Touch: tap picks an item; hold, then drag, boxes an area; a plain drag scrolls.
    // The shield takes every touch (touch-action: none), so the phone browser never scrolls on its
    // own: once it has started, iPhone Safari won't stop for a box, and the app would move under
    // it. A plain drag scrolls the page from here instead, and glides on after a flick.
    type Touching = { x: number; y: number; timer: number; held: boolean; moved: boolean; last?: { x: number; y: number }; at: { x: number; y: number; t: number }; v: { x: number; y: number } };
    let touch: Touching | undefined;
    let glide = 0;
    const stopGlide = () => {
      cancelAnimationFrame(glide);
      glide = 0;
    };
    const scrollPage = (x: number, y: number, dx: number, dy: number) => {
      if (!scrollUnder(x, y, dx, dy)) window.scrollBy(dx, dy);
    };
    const glideFrom = (x: number, y: number, v: { x: number; y: number }) => {
      let last = performance.now();
      const step = (now: number) => {
        const dt = Math.min(now - last, 50);
        last = now;
        const k = Math.pow(0.95, dt / 16);
        v = { x: v.x * k, y: v.y * k };
        if (Math.hypot(v.x, v.y) < 0.05) return void (glide = 0);
        scrollPage(x, y, v.x * dt, v.y * dt);
        glide = requestAnimationFrame(step);
      };
      glide = requestAnimationFrame(step);
    };
    s.addEventListener("touchstart", (e) => {
      stopGlide();
      if (touch) clearTimeout(touch.timer);
      touch = undefined;
      if (e.touches.length !== 1) return;
      const t = e.touches[0] as Touch;
      const current: Touching = { x: t.clientX, y: t.clientY, timer: 0, held: false, moved: false, at: { x: t.clientX, y: t.clientY, t: e.timeStamp }, v: { x: 0, y: 0 } };
      current.timer = window.setTimeout(() => {
        current.held = true;
        navigator.vibrate?.(10);
      }, holdMs);
      touch = current;
    }, { passive: true });
    s.addEventListener("touchmove", (e) => {
      if (e.cancelable) e.preventDefault();
      if (!touch) return;
      const t = e.touches[0] as Touch;
      if (touch.held) {
        touch.last = { x: t.clientX, y: t.clientY };
        drawMark(boxFrom(touch, t.clientX, t.clientY), true);
        return;
      }
      if (!touch.moved && Math.hypot(t.clientX - touch.x, t.clientY - touch.y) > slop) {
        clearTimeout(touch.timer);
        touch.moved = true;
      }
      if (!touch.moved) return;
      const dx = touch.at.x - t.clientX;
      const dy = touch.at.y - t.clientY;
      const dt = Math.max(e.timeStamp - touch.at.t, 1);
      // How fast the finger moves, in pixels a millisecond, smoothed, for the glide after a flick.
      touch.v = { x: touch.v.x * 0.2 + (dx / dt) * 0.8, y: touch.v.y * 0.2 + (dy / dt) * 0.8 };
      touch.at = { x: t.clientX, y: t.clientY, t: e.timeStamp };
      scrollPage(touch.x, touch.y, dx, dy);
    }, { passive: false });
    const endTouch = (e: TouchEvent, cancelled: boolean) => {
      if (!touch) return;
      const t = touch;
      clearTimeout(t.timer);
      touch = undefined;
      if (t.moved && !cancelled && e.timeStamp - t.at.t < 100) glideFrom(t.x, t.y, t.v);
      if (cancelled || t.moved) return;
      if (e.cancelable) e.preventDefault(); // no click after the tap
      const box = t.last ? boxFrom(t, t.last.x, t.last.y) : undefined;
      if (box && box.width > slop && box.height > slop) markBoxArea(box);
      else markItem(t.x, t.y);
    };
    s.addEventListener("touchend", (e) => endTouch(e, false), { passive: false });
    s.addEventListener("touchcancel", (e) => endTouch(e, true));
  }

  // ---- Note sheet -----------------------------------------------------------------------------
  function makeSheet() {
    const form = el("form", "sheet");
    form.setAttribute("role", "dialog");
    const to = addTo;
    form.setAttribute("aria-label", to ? `Add to ${to}` : "New note");
    const head = el("div", "sheet-head");
    const title = el("strong");
    title.textContent = to ? `Add to ${to}` : "New note";
    const where = el("span", "where");
    head.append(title, where);
    const text = el("textarea");
    text.placeholder = to ? "What does this add?" : "What's wrong, or what would be better?";
    text.setAttribute("aria-label", "Note");
    const tagBox = el("div", "tags");
    tagBox.setAttribute("role", "group");
    tagBox.setAttribute("aria-label", "Tags");
    const tagButtons = tags.map((name) => {
      const b = el("button");
      b.type = "button";
      b.textContent = name;
      b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", () => b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true")));
      tagBox.append(b);
      return b;
    });
    const actions = el("div", "actions");
    const error = el("span", "error");
    const cancel = el("button", "cancel");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    const save = el("button", "save");
    save.type = "submit";
    save.textContent = "Save";
    save.disabled = true;
    actions.append(error, cancel, save);
    const keys = el("div", "keys");
    keys.textContent = coarse ? "Enter saves · /tag" : "Enter saves · Shift+Enter new line · /tag";
    const suggest = el("div", "suggest");
    suggest.setAttribute("role", "listbox");
    suggest.hidden = true;
    form.append(head, text, tagBox, keys, actions, suggest);

    // "/tag" in the text sets that tag: suggestions while typing it, and any left are taken on save.
    const pressTag = (name: string) => tagButtons.find((b) => b.textContent?.toLowerCase() === name.toLowerCase())?.setAttribute("aria-pressed", "true");
    const slashAt = () => /(^|\s)\/(\w*)$/.exec(text.value.slice(0, text.selectionStart));
    let options: string[] = [];
    let pick = 0;
    const showSuggest = () => {
      const m = slashAt();
      options = m ? tags.filter((t) => t.toLowerCase().startsWith((m[2] ?? "").toLowerCase())) : [];
      suggest.hidden = options.length === 0;
      if (suggest.hidden) return;
      pick = Math.min(pick, options.length - 1);
      suggest.replaceChildren(...options.map((name, i) => {
        const b = el("button");
        b.type = "button";
        b.setAttribute("role", "option");
        b.setAttribute("aria-selected", String(i === pick));
        const word = el("span");
        word.textContent = name;
        const slash = el("span", "slash");
        slash.textContent = `/${name.toLowerCase()}`;
        b.append(word, slash);
        b.addEventListener("pointerdown", (e) => e.preventDefault());
        b.addEventListener("click", () => choose(name));
        return b;
      }));
      suggest.style.top = `${text.offsetTop + text.offsetHeight + 4}px`;
    };
    const choose = (name: string) => {
      const m = slashAt();
      if (m) {
        const start = (text.selectionStart ?? 0) - m[0].length + (m[1] ?? "").length;
        text.value = (text.value.slice(0, start) + text.value.slice(text.selectionStart ?? 0)).replace(/ {2,}/g, " ");
        text.setSelectionRange(start, start);
      }
      pressTag(name);
      options = [];
      suggest.hidden = true;
      text.dispatchEvent(new Event("input"));
      text.focus();
    };
    /** Takes any "/tag" left in the text as that tag and removes it from the text. */
    const takeSlashTags = () => {
      const names = new Map(tags.map((t) => [t.toLowerCase(), t]));
      text.value = text.value
        .replace(/(^|\s)\/(\w+)(?=\s|$)/g, (all, space: string, word: string) => (names.has(word.toLowerCase()) ? (pressTag(word), space) : all))
        .replace(/[ \t]{2,}/g, " ")
        .trim();
    };
    text.addEventListener("input", () => {
      save.disabled = text.value.trim() === "";
      showSuggest();
    });
    text.addEventListener("keydown", (e) => {
      if (!suggest.hidden && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
        e.preventDefault();
        pick = (pick + (e.key === "ArrowDown" ? 1 : options.length - 1)) % options.length;
        return showSuggest();
      }
      if (!suggest.hidden && (e.key === "Tab" || (e.key === "Enter" && !e.shiftKey))) {
        e.preventDefault();
        return choose(options[pick] as string);
      }
      if (!suggest.hidden && e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        suggest.hidden = true;
        return;
      }
      // Enter saves and closes note-taking; Shift+Enter is a new line.
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
        e.preventDefault();
        takeSlashTags();
        save.disabled = text.value.trim() === "";
        if (!save.disabled) form.requestSubmit();
      }
    });
    text.addEventListener("blur", () => setTimeout(() => (suggest.hidden = true), 150));
    cancel.addEventListener("click", stopAll);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      void submit();
    });
    // A popover on Reviewist's button, like the notes list, kept above the on-screen keyboard.
    const vv = window.visualViewport;
    let spot: DOMRect | undefined;
    const lift = () => {
      spot ??= button.getBoundingClientRect();
      const keyboard = vv ? window.innerHeight - vv.height - vv.offsetTop : 0;
      placePopover(form, spot, { width: 320, lift: keyboard > 0 ? keyboard + gap : 0 });
      placeBanner();
    };
    vv?.addEventListener("resize", lift, { signal });
    vv?.addEventListener("scroll", lift, { signal });
    window.addEventListener("resize", () => sheet?.form === form && ((spot = undefined), lift()), { signal });

    async function submit() {
      if (!target || save.disabled) return;
      const t = target;
      save.disabled = true;
      save.textContent = "Saving…";
      error.textContent = "";
      takeSlashTags();
      const chosen = tagButtons.filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent ?? "");
      const page: PageCapture = {
        page: (location.pathname + location.search + location.hash).slice(0, 2048),
        device: describeDevice(navigator.userAgent, window.innerWidth, window.innerHeight, window.devicePixelRatio, navigator.maxTouchPoints),
        mark: {
          kind: t.kind,
          x: t.capturedAt.box.x + window.scrollX,
          y: t.capturedAt.box.y + window.scrollY,
          width: t.capturedAt.box.width,
          height: t.capturedAt.box.height,
          viewport: t.capturedAt.viewport,
          selector: selectorOf(t.subject).slice(0, 1000),
        },
        components: t.inspected.components,
        // Next.js's own error popup is no part of the app, so its HTML is left out.
        html: t.error || t.subject.getRootNode() !== document ? undefined : htmlOf(t.subject, (e) => isOurs(e)) || undefined,
        screenshot: await t.shot,
        ...(t.error ? { error: t.error } : {}),
      };
      const clientId = newClientId();
      const item: Outgoing = { clientId, savedAt: Date.now(), body: { clientId, text: text.value, tags: chosen, capture: page, ...(to ? { addTo: to } : {}) } };
      await keep(item);
      const r = await send(item);
      await updateCount();
      if (r.ok && to) {
        stopAll();
        toast(`Added to ${r.id}.`);
        openNotes(r.id);
      } else if (r.ok) {
        stopAll();
        toast(`Saved as ${r.id}.`);
      } else if (r.retry) {
        stopAll();
        toast("Kept on this device. It will be sent when Reviewist can be reached.");
      } else {
        error.textContent = r.error;
        save.disabled = false;
        save.textContent = "Save";
      }
    }

    return {
      form,
      text,
      chosen: () => tagButtons.filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent ?? ""),
      choose(names: string[]) {
        for (const b of tagButtons) b.setAttribute("aria-pressed", String(names.includes(b.textContent ?? "")));
      },
      show(t: Target) {
        const first = t.inspected.components[0]?.name;
        where.textContent = t.error || t.subject.closest?.("[data-issues]") ? "Next.js error" : first ? first : `<${t.subject.localName}>`;
        // A note about an error starts with the error and Bug, ready to save or add to.
        if (t.error && text.value.trim() === "" && !to) {
          const placeOf = t.error.location ?? "";
          text.value = `${t.error.kind ? `${t.error.kind}: ` : ""}${t.error.message}${placeOf ? `\n${placeOf}` : ""}`.slice(0, 2000);
          text.dispatchEvent(new Event("input"));
          pressTag("Bug");
        }
        lift();
      },
    };
  }

  function compose() {
    state = "composing";
    notes.close();
    showShield();
    hint?.remove();
    hint = undefined;
    if (!sheet) {
      dropClosing(root);
      sheet = makeSheet();
      root.append(sheet.form);
      if (target) sheet.show(target);
      grow(sheet.form);
      if (!coarse) sheet.text.focus();
    }
    if (target) sheet.show(target);
    renderButton();
    // On a phone the sheet covers the bottom of the page: bring the mark into view above it.
    const t = target;
    requestAnimationFrame(() => {
      if (!sheet || !t) return;
      const top = sheet.form.getBoundingClientRect().top;
      const box = markBox(t);
      if (box.y + box.height > top - 8) window.scrollBy({ top: Math.min(box.y - 16, box.y + box.height - top + 24) });
    });
  }

  // ---- Shortcuts: long-press on a phone, right-click on desktop -------------------------------
  const skipLongPress = (e: Element | null) =>
    !!e?.closest("a[href], img, picture, video, input, textarea, select, [contenteditable=''], [contenteditable='true']");

  let press: { x: number; y: number; timer: number } | undefined;
  let pressedAt = 0;
  const releaseSelection = () => {
    const s = document.documentElement.style;
    s.removeProperty("-webkit-user-select");
    s.removeProperty("user-select");
    s.removeProperty("-webkit-touch-callout");
  };
  if (config.longPress) {
    document.addEventListener("touchstart", (e) => {
      if (state !== "idle" || e.touches.length !== 1 || isOurs(e.target as Node)) return;
      const t = e.touches[0] as Touch;
      if (skipLongPress(t.target as Element)) return;
      const p = { x: t.clientX, y: t.clientY, timer: 0 };
      p.timer = window.setTimeout(() => {
        press = undefined;
        pressedAt = Date.now();
        // Stop the phone from selecting text or showing its own menu for this press.
        const s = document.documentElement.style;
        s.setProperty("-webkit-user-select", "none");
        s.setProperty("user-select", "none");
        s.setProperty("-webkit-touch-callout", "none");
        getSelection()?.removeAllRanges();
        navigator.vibrate?.(10);
        markItem(p.x, p.y);
      }, holdMs);
      press = p;
    }, { capture: true, passive: true, signal });
    document.addEventListener("touchmove", (e) => {
      const t = e.touches[0];
      if (press && t && Math.hypot(t.clientX - press.x, t.clientY - press.y) > slop) {
        clearTimeout(press.timer);
        press = undefined;
      }
    }, { capture: true, passive: true, signal });
    const endPress = (e: TouchEvent) => {
      if (press) clearTimeout(press.timer);
      press = undefined;
      if (Date.now() - pressedAt < 3000 && pressedAt) {
        if (e.cancelable) e.preventDefault();
        pressedAt = 0;
        setTimeout(releaseSelection, 400);
      }
    };
    document.addEventListener("touchend", endPress, { capture: true, passive: false, signal });
    document.addEventListener("touchcancel", endPress, { capture: true, signal });
    document.addEventListener("selectstart", (e) => {
      if (pressedAt && Date.now() - pressedAt < 3000) e.preventDefault();
    }, { capture: true, signal });

    document.addEventListener("contextmenu", (e) => {
      if (isOurs(e.target as Node)) return;
      const fromTouch = (e as PointerEvent).pointerType === "touch" || press !== undefined || (pressedAt && Date.now() - pressedAt < 3000);
      if (fromTouch) {
        if (pressedAt || state !== "idle") e.preventDefault();
        return;
      }
      if (e.shiftKey || state !== "idle") return;
      e.preventDefault();
      openMenu(e.clientX, e.clientY, e.target as Element);
    }, { capture: true, signal });
  }

  let menu: HTMLElement | undefined;
  const closeMenu = () => {
    menu?.remove();
    menu = undefined;
  };
  function openMenu(x: number, y: number, at: Element) {
    closeMenu();
    menu = el("div", "menu");
    menu.setAttribute("role", "menu");
    const selected = getSelection()?.toString() ?? "";
    const link = at.closest("a[href]") as HTMLAnchorElement | null;
    const item = (label: string, enabled: boolean, run: () => void) => {
      const b = el("button");
      b.type = "button";
      b.setAttribute("role", "menuitem");
      b.textContent = label;
      b.disabled = !enabled;
      b.addEventListener("click", () => {
        closeMenu();
        run();
      });
      menu?.append(b);
      return b;
    };
    const first = item("Feedback", true, () => {
      const inspected = inspect(at);
      setTarget(capture({ kind: "item", anchor: inspected.outline, subject: at, inspected }));
    });
    item("Copy", selected !== "", () => {
      if (navigator.clipboard && window.isSecureContext) void navigator.clipboard.writeText(selected);
      else document.execCommand("copy");
    });
    if (link) item("Open link in new tab", true, () => window.open(link.href, "_blank", "noopener"));
    root.append(menu);
    const r = menu.getBoundingClientRect();
    menu.style.left = `${Math.min(x, window.innerWidth - r.width - 8)}px`;
    menu.style.top = `${Math.min(y, window.innerHeight - r.height - 8)}px`;
    first.focus({ preventScroll: true });
  }
  document.addEventListener("pointerdown", (e) => {
    if (menu && !e.composedPath().includes(menu)) closeMenu();
  }, { capture: true, signal });
  window.addEventListener("blur", closeMenu, { signal });
  document.addEventListener("scroll", closeMenu, { capture: true, passive: true, signal });

  // A click or tap on the app, outside Reviewist, closes the notes list like a popover, unless
  // something typed there isn't sent yet (the owner, 2026-12-14). Marking never runs while the
  // list is open. Presses on Reviewist's own parts (button, pill, menu, screenshot popup) don't count.
  document.addEventListener("pointerdown", (e) => {
    if (!notes.isOpen() || state !== "idle" || e.composedPath().includes(host) || notes.hasDraft()) return;
    notes.close();
    renderButton();
  }, { capture: true, signal });

  // Space with the notes list open takes a new note, or adds a new mark to the note open in it,
  // unless something is being typed in.
  const typing = (e: Event) => {
    const t = e.composedPath()[0];
    return t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
  };
  document.addEventListener("keydown", (e) => {
    if (e.key !== " " || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !notes.isOpen() || typing(e)) return;
    const open = notes.openNoteId();
    e.preventDefault();
    e.stopPropagation();
    notes.close();
    startMarking(open);
  }, { capture: true, signal });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (menu) return void closeMenu();
    if (notes.isOpen()) return void notes.close();
    if (state === "marking" || (state === "composing" && (!sheet || sheet.text.value.trim() === ""))) {
      e.stopPropagation();
      stopAll();
    }
  }, { capture: true, signal });

  // ---- Next.js errors: "Save as bug?" once for each new error (step 6) --------------------------
  let offerCard: HTMLElement | undefined;
  const closeOffer = () => {
    if (offerCard) shrink(offerCard);
    offerCard = undefined;
  };
  /** Shows the offer, unless Reviewist is busy; then the error waits. */
  function offerError(error: PageError): boolean {
    if (state !== "idle" || notes.isOpen() || offerCard || document.visibilityState !== "visible") return false;
    const card = el("div", "offer");
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", "Save this error as a bug?");
    const title = el("strong");
    title.textContent = "Save this error as a bug?";
    const what = el("div", "what");
    what.textContent = `${error.kind ? `${error.kind}: ` : ""}${error.message}`.slice(0, 300);
    const where = el("div", "where");
    where.textContent = error.location ?? "";
    const actions = el("div", "actions");
    const no = el("button", "cancel");
    no.type = "button";
    no.textContent = "Not now";
    const yes = el("button", "save");
    yes.type = "button";
    yes.textContent = "Save as bug";
    actions.append(no, yes);
    card.append(title, what, ...(where.textContent ? [where] : []), actions);
    no.addEventListener("click", closeOffer);
    yes.addEventListener("click", () => {
      closeOffer();
      const on = errorPopup() ?? issuesPill() ?? profile.badge?.();
      if (on) markError(on, error);
      else startMarking();
    });
    dropClosing(root);
    root.append(card);
    placePopover(card, button.getBoundingClientRect(), { width: 320 });
    grow(card);
    offerCard = card;
    return true;
  }
  if (nextjs && config.offerErrors) watchNewErrors(config.app, offerError, every);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && offerCard) closeOffer();
  }, { capture: true, signal });

  // Start once everything above is defined.
  place();
  // Follow the badge frame by frame, so the button keeps up while it's dragged and moves as soon
  // as its menu opens or closes. Only a change places it again. Browsers pause this in a hidden tab.
  const track = () => {
    if (signal.aborted) return;
    const r = (e: Element | null | undefined) => {
      const b = e?.getBoundingClientRect();
      return b ? `${b.left},${b.top},${b.width},${b.height}` : "-";
    };
    // Held from the badge's edges, only a change to its style, size or menu moves the button;
    // otherwise it follows the badge's measured position, such as while it's dragged.
    const badgeEl = profile.badge?.();
    const corner = cornerOf(badgeEl);
    if (corner && corner !== "moving") lastCorner = corner;
    if (badgeEl && (corner === "moving" || train)) {
      // Dragged, or docked while the button is still rolling along the path behind it.
      const caughtUp = followBadge(badgeEl.getBoundingClientRect(), performance.now(), corner !== "moving");
      placedFor = "";
      if (caughtUp) dock();
      return void requestAnimationFrame(track);
    }
    if (train) dock();
    if (pillWanted() === pill.hidden) renderButton();
    const key = corner && corner !== "moving"
      ? `${corner.key}|${menuOpen()}|${button.className}`
      : `${r(badgeEl)}|${r(profile.menu?.())}|${window.innerWidth}x${window.innerHeight}`;
    if (key !== placedFor) {
      placedFor = key;
      place();
    }
    requestAnimationFrame(track);
  };
  requestAnimationFrame(track);
  window.addEventListener("resize", place, { signal });
  document.addEventListener("visibilitychange", checkStatus, { signal });
  every(checkStatus, 4000);
  window.addEventListener("online", () => void flush(), { signal });
  every(() => void flush(), 20_000);
  restore();
  notes.showPending();
  void checkStatus();
  void flush();

  /** Picks up the mark and the note an older overlay handed over when it reloaded. */
  function restore() {
    const h = window.__reviewistHandoff;
    delete window.__reviewistHandoff;
    if (h?.format !== 1) return;
    if (h.updated) setPillStatus({ text: "Reviewist updated", tone: "done", until: Date.now() + 3000 });
    if (h.state === "marking") return startMarking(h.addTo);
    if (h.state !== "composing" || !h.target) return;
    addTo = h.addTo;
    setTarget(h.target);
    if (!sheet) return;
    sheet.text.value = h.text ?? "";
    sheet.text.dispatchEvent(new Event("input"));
    sheet.choose(h.tags ?? []);
  }
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  return e;
}

boot();
