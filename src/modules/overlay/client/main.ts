/**
 * The overlay in the page: the button, mark mode, long-press and right-click, and the note
 * sheet. It runs before the app's own code and lives in a shadow root, so the app's styles
 * and scripts and ours stay apart. Text from the page is only ever set as text, never as markup.
 */
import { type Box, describeDevice, htmlOf, inspect, inspectArea, type PageCapture, screenshot, selectorOf } from "../../capture/client.ts";
import { clientProfiles } from "../../setup/client.ts";
import { configGlobal, notesPath, type OverlayConfig, requestHeader } from "../config.ts";
import { drop, keep, newClientId, type Outgoing, waiting } from "./outbox.ts";
import { closeIcon, markIcon, styles } from "./styles.ts";

declare global {
  interface Window {
    __reviewist?: { version: number; state(): string };
    [configGlobal]?: Partial<OverlayConfig>;
  }
}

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
};

function boot(): void {
  if (window.__reviewist) return;
  const config: OverlayConfig = {
    app: "",
    appName: "",
    profile: "other",
    holdTime: 0.4,
    longPress: true,
    ...window[configGlobal],
  };
  const holdMs = Math.max(100, config.holdTime * 1000);
  const profile = clientProfiles[config.profile] ?? {};
  const coarse = matchMedia("(pointer: coarse)").matches;

  // ---- Host, kept attached ----------------------------------------------------------------
  const host = document.createElement("reviewist-overlay");
  host.setAttribute("style", "all: initial; position: absolute; left: 0; top: 0; width: 0; height: 0; z-index: 2147483647; display: block;");
  const root = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = styles;
  const marks = el("div", "marks");
  const button = el("button", "button");
  button.type = "button";
  root.append(style, marks, button);
  const isOurs = (n: Node | null | undefined) => !!n && (n === host || host.contains(n));

  // React can remove nodes it didn't render, and frameworks add their own overlays later, so
  // put ours back, last, whenever that happens.
  const attach = () => {
    const parent = document.documentElement;
    if (host.parentNode !== parent || parent.lastElementChild !== host) parent.appendChild(host);
  };
  attach();
  new MutationObserver(attach).observe(document.documentElement, { childList: true });
  setInterval(attach, 1000);

  // ---- State --------------------------------------------------------------------------------
  let state: "idle" | "marking" | "composing" = "idle";
  let target: Target | undefined;
  let shield: HTMLElement | undefined;
  let hint: HTMLElement | undefined;
  let sheet: ReturnType<typeof makeSheet> | undefined;
  let markEl: HTMLElement | undefined;
  window.__reviewist = { version: 1, state: () => state };

  // ---- Button ---------------------------------------------------------------------------------
  const count = el("span", "count");
  const renderButton = () => {
    button.innerHTML = state === "idle" ? markIcon : closeIcon;
    button.classList.toggle("active", state !== "idle");
    button.setAttribute("aria-label", state === "idle" ? "Reviewist: mark a problem" : "Reviewist: stop marking");
    if (count.textContent) button.append(count);
  };
  renderButton();
  button.addEventListener("click", (e) => {
    e.stopPropagation();
    if (state === "idle") startMarking();
    else stopAll();
  });

  // The button stacks above the framework's badge, or below it when the badge is at the top,
  // and moves beside the badge's menu while that is open. Without a badge it uses its own corner.
  const place = () => {
    const s = button.style;
    const badge = profile.badge?.()?.getBoundingClientRect();
    const size = 44;
    const gap = 8;
    if (badge && badge.width > 0 && badge.height > 0) {
      const leftSide = badge.left + badge.width / 2 < window.innerWidth / 2;
      const menu = profile.menu?.()?.getBoundingClientRect();
      s.bottom = s.right = "";
      if (menu && menu.width > 0 && menu.height > 0) {
        const top = badge.top + badge.height / 2 - size / 2;
        const left = leftSide ? Math.max(badge.right, menu.right) + gap : Math.min(badge.left, menu.left) - gap - size;
        s.top = `${Math.max(gap, Math.min(window.innerHeight - size - gap, top))}px`;
        s.left = `${left}px`;
      } else {
        const atBottom = badge.top + badge.height / 2 > window.innerHeight / 2;
        const top = atBottom ? badge.top - gap - size : badge.bottom + gap;
        const left = badge.left + badge.width / 2 - size / 2;
        s.top = `${Math.max(gap, Math.min(window.innerHeight - size - gap, top))}px`;
        s.left = `${Math.max(gap, Math.min(window.innerWidth - size - gap, left))}px`;
      }
    } else {
      s.top = s.left = "";
      s.right = "max(16px, env(safe-area-inset-right))";
      s.bottom = "max(16px, env(safe-area-inset-bottom))";
    }
    placeBanner();
  };

  // ---- Status: dev server and Reviewist itself ----------------------------------------------
  let banner: HTMLElement | undefined;
  const showBanner = (text: string | undefined) => {
    if (!text) return void (banner?.remove(), (banner = undefined));
    if (!banner) {
      banner = el("div", "banner");
      banner.setAttribute("role", "status");
      root.append(banner);
    }
    banner.textContent = text;
    placeBanner();
  };
  function placeBanner() {
    if (!banner) return;
    const b = button.getBoundingClientRect();
    banner.style.bottom = `${window.innerHeight - b.top + 8}px`;
    if (b.left + b.width / 2 < window.innerWidth / 2) {
      banner.style.left = `${Math.max(12, b.left)}px`;
      banner.style.right = "";
    } else {
      banner.style.right = `${Math.max(12, window.innerWidth - b.right)}px`;
      banner.style.left = "";
    }
  }
  const checkStatus = async () => {
    if (document.visibilityState !== "visible") return;
    try {
      const r = await fetch("/__reviewist/status", { cache: "no-store" });
      const s = (await r.json()) as { devServer?: string };
      showBanner(s.devServer === "down" ? "The app's dev server has stopped. You can still save notes." : undefined);
      void flush();
    } catch {
      showBanner("Reviewist can't be reached. Notes you save wait on this device.");
    }
  };

  // ---- Outbox ---------------------------------------------------------------------------------
  const updateCount = async () => {
    const n = (await waiting()).length;
    count.textContent = n ? String(n) : "";
    if (n) button.append(count);
    else count.remove();
    button.title = n ? `${n} note${n === 1 ? "" : "s"} waiting to be sent` : "";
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
  document.addEventListener("scroll", follow, { capture: true, passive: true });
  window.addEventListener("resize", follow);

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

  const markItem = (x: number, y: number) => {
    const subject = elementAt(x, y);
    if (!subject) return;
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
    root.insertBefore(shield, button);
    wireShield(shield);
  }

  function startMarking() {
    state = "marking";
    showShield();
    hint = el("div", "hint");
    hint.textContent = coarse
      ? "Tap an item, or hold and then drag to box an area."
      : "Click an item, or drag to box an area. Esc to stop.";
    root.append(hint);
    renderButton();
  }

  function stopAll() {
    state = "idle";
    target = undefined;
    shield?.remove();
    shield = undefined;
    hint?.remove();
    hint = undefined;
    sheet?.form.remove();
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
  });
  window.addEventListener("mouseup", (e) => {
    if (!down || !shield) return;
    const start = down;
    down = undefined;
    if (dragging) markBoxArea(boxFrom(start, e.clientX, e.clientY));
    else markItem(start.x, start.y);
  });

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
      if (!touch) return;
      const t = e.touches[0] as Touch;
      if (touch.held) {
        e.preventDefault();
        touch.last = { x: t.clientX, y: t.clientY };
        drawMark(boxFrom(touch, t.clientX, t.clientY), true);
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
    form.setAttribute("aria-label", "New note");
    const head = el("div", "sheet-head");
    const title = el("strong");
    title.textContent = "New note";
    const where = el("span", "where");
    head.append(title, where);
    const text = el("textarea");
    text.placeholder = "What's wrong, or what would be better?";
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
    form.append(head, text, tagBox, actions);

    text.addEventListener("input", () => (save.disabled = text.value.trim() === ""));
    cancel.addEventListener("click", stopAll);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      void submit();
    });
    // Keep the sheet above the on-screen keyboard.
    const vv = window.visualViewport;
    const lift = () => {
      if (!vv || window.innerWidth > 640) return void (form.style.bottom = "");
      form.style.bottom = `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop)}px`;
    };
    vv?.addEventListener("resize", lift);
    vv?.addEventListener("scroll", lift);

    async function submit() {
      if (!target || save.disabled) return;
      const t = target;
      save.disabled = true;
      save.textContent = "Saving…";
      error.textContent = "";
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
        html: htmlOf(t.subject, (e) => isOurs(e)) || undefined,
        screenshot: await t.shot,
      };
      const clientId = newClientId();
      const item: Outgoing = { clientId, savedAt: Date.now(), body: { clientId, text: text.value, tags: chosen, capture: page } };
      await keep(item);
      const r = await send(item);
      await updateCount();
      if (r.ok) {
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
      show(t: Target) {
        const first = t.inspected.components[0]?.name;
        where.textContent = first ? first : `<${t.subject.localName}>`;
        lift();
      },
    };
  }

  function compose() {
    state = "composing";
    showShield();
    hint?.remove();
    hint = undefined;
    if (!sheet) {
      sheet = makeSheet();
      root.append(sheet.form);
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
    }, { capture: true, passive: true });
    document.addEventListener("touchmove", (e) => {
      const t = e.touches[0];
      if (press && t && Math.hypot(t.clientX - press.x, t.clientY - press.y) > slop) {
        clearTimeout(press.timer);
        press = undefined;
      }
    }, { capture: true, passive: true });
    const endPress = (e: TouchEvent) => {
      if (press) clearTimeout(press.timer);
      press = undefined;
      if (Date.now() - pressedAt < 3000 && pressedAt) {
        if (e.cancelable) e.preventDefault();
        pressedAt = 0;
        setTimeout(releaseSelection, 400);
      }
    };
    document.addEventListener("touchend", endPress, { capture: true, passive: false });
    document.addEventListener("touchcancel", endPress, { capture: true });
    document.addEventListener("selectstart", (e) => {
      if (pressedAt && Date.now() - pressedAt < 3000) e.preventDefault();
    }, true);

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
    }, true);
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
  }, true);
  window.addEventListener("blur", closeMenu);
  document.addEventListener("scroll", closeMenu, { capture: true, passive: true });

  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    if (menu) return void closeMenu();
    if (state === "marking" || (state === "composing" && (!sheet || sheet.text.value.trim() === ""))) {
      e.stopPropagation();
      stopAll();
    }
  }, true);

  // Start once everything above is defined.
  place();
  setInterval(place, 300);
  window.addEventListener("resize", place);
  document.addEventListener("visibilitychange", checkStatus);
  setInterval(checkStatus, 4000);
  window.addEventListener("online", () => void flush());
  setInterval(() => void flush(), 20_000);
  void checkStatus();
  void flush();
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  return e;
}

boot();
