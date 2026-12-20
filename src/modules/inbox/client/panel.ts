/**
 * The notes panel in the app's pages: this app's open notes, with search, status chips and
 * checkboxes to send several to an agent; its closed notes under Archived, which can be reopened;
 * and its agent sessions. Since decision 0018 it is the only inbox. Setting up agents, installing
 * updates and clearing the archive are commands on the PC.
 * Since decision 0036 it has two windows that work the same way, Dev and Live, picked with the tabs
 * in its header or with Tab. Dev holds the notes in `reviewist/`; Live holds the live app's reports
 * and the notes marked in Live, read through its feedback route. Live shows a red LIVE label and edge.
 */
import { enterHint, enterSends } from "../../../core/client/enter-sends.ts";
import { showPicture } from "../../../core/client/lightbox.ts";
import type { AgentsData, RunInfo } from "../../agents/client.ts";
import { matchesSearch, sessionsIn, statusChips, type Workspace } from "../shared.ts";
import type { LiveList, LiveSummary, LiveView, NoteSummary, NoteView } from "../types.ts";
import { api } from "./api.ts";
import { button, closeIcon, el, statusClass } from "./dom.ts";
import { draftOf, itemName, liveRow, liveWords, renderReport } from "./live.ts";
import { noteTools, runLabels, statusMenu } from "./tools.ts";

export type PanelOptions = {
  appName: string;
  /** The window it opens on: the one used last. */
  window: Workspace;
  /** Another window was chosen, by its tab or with Tab. */
  onWindow(w: Workspace): void;
  toast(text: string): void;
  /** Show me for a note on this page or another. */
  showMe(note: NoteView): void;
  onClose(): void;
};

/** `stop` ends its loading; whoever placed the element removes it. */
export type Panel = {
  element: HTMLElement;
  openNote(id: string): void;
  /** The Dev note shown, or undefined while the list is, or in Live (a mark can't be added to a live record). */
  noteId(): string | undefined;
  /** The window shown. */
  window(): Workspace;
  /** Something typed and not yet sent: a reply, or a GitHub issue form that's open. */
  hasDraft(): boolean;
  stop(): void;
};

const noticeKey = "reviewist-update-hidden";
const dismissed = () => {
  try {
    return localStorage.getItem(noticeKey);
  } catch {
    return null;
  }
};

const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

export function makePanel(options: PanelOptions): Panel {
  const panel = el("div", "panel");
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-label", "Notes");
  const head = el("div", "panel-head");
  const body = el("div", "panel-body");
  // The list in a column on the left and the open note filling the rest (the owner, 2026-12-14).
  const side = el("div", "side");
  side.setAttribute("aria-label", "Notes");
  const note = el("div", "note");
  const split = el("div", "split");
  split.append(side, note);
  body.append(split);
  // A release on offer, above the list and note (decision 0018).
  const notice = el("div", "update-notice");
  notice.hidden = true;
  panel.append(head, notice, body);
  let alive = true;
  let win: Workspace = options.window;
  panel.classList.toggle("live", win === "live");
  let tab: "open" | "archived" | "sessions" = "open";
  /** The live app's reports and Live notes (v1.1 step 5), when `feedback.source` is set. */
  let live: LiveList | undefined;
  /** Live is set up: it has a source, or a source that can't be read (which says what's wrong). */
  const liveSet = () => !!(live && (live.source || live.error));
  /** Live's Archived holds Closed (Fixed to its user) and Won't do; Open holds the rest. */
  const isClosed = (r: LiveSummary) => r.status === "Closed" || r.status === "Won't do";
  const liveOpen = () => (live?.reports ?? []).filter((r) => !isClosed(r));
  const liveClosed = () => (live?.reports ?? []).filter(isClosed);
  let search = "";
  let statusFilter = "";
  /**
   * Select mode (the owner, 2026-12-14): Select turns it on; click selects one note, Ctrl or Cmd
   * click toggles one, Shift click selects a range, Ctrl or Cmd+A selects all, a drag in the list
   * draws a box, and on a phone a tap toggles. The selected notes go to Send or Copy prompt.
   */
  let selecting = false;
  const chosen = new Set<string>();
  /** Where a Shift click's range starts. */
  let anchorId: string | undefined;
  const coarse = matchMedia("(pointer: coarse)").matches;
  let agents: AgentsData | undefined;
  // The list column: tabs, then (on Open) search, status chips and the chosen notes' buttons, then the rows.
  const tabsBox = el("div");
  const searchBox = el("input", "search");
  searchBox.type = "search";
  searchBox.placeholder = "Search notes";
  searchBox.setAttribute("aria-label", "Search notes");
  searchBox.addEventListener("input", () => ((search = searchBox.value), renderList()));
  const chipsBox = el("div", "filter-chips");
  chipsBox.setAttribute("role", "group");
  chipsBox.setAttribute("aria-label", "Status");
  const chooseBox = el("div", "choose");
  const listBox = el("div", "list");
  const listError = el("div", "error");
  side.append(tabsBox, searchBox, chipsBox, chooseBox, listError, listBox);
  let open: NoteSummary[] = [];
  let archived: NoteSummary[] = [];
  let lastKey = "";
  let shownId: string | undefined;
  /** Set when a note was asked for by ID, so loading the list doesn't swap it for the first. */
  let pinned = false;
  /** Bumped each time the list or note changes, so a slow load can't show an old one. */
  let turn = 0;

  /**
   * The app's name, or on a narrow screen with a note open, Back and the note's ID; then the Dev
   * and Live tabs, and in Live the red LIVE label.
   */
  const header = () => {
    head.replaceChildren();
    const reading = shownId !== undefined;
    // Container queries can't style the panel itself, so its parts carry the class.
    for (const e of [head, split]) e.classList.toggle("reading", reading);
    // The title on the left, Dev and Live in the middle, Close on the right.
    const left = el("div", "head-left");
    if (reading) left.append(button(tab === "archived" ? "‹ Archived" : win === "live" ? "‹ Live" : "‹ Notes", "back", () => showList()));
    left.append(el("strong", "t-app", `Notes · ${options.appName}`));
    if (reading) left.append(el("strong", "t-note", win === "live" ? `Report ${shownId}` : shownId));
    const wins = el("div", "win-tabs");
    wins.setAttribute("role", "group");
    wins.setAttribute("aria-label", "Window");
    for (const [w, label] of [["dev", "Dev"], ["live", "Live"]] as const) {
      const b = button(label, w === win ? "win on" : "win", () => switchWindow(w));
      b.dataset.window = w;
      b.setAttribute("aria-pressed", String(w === win));
      b.title = "Tab switches between Dev and Live";
      // In Live, a red dot beside its name marks where you are (with the red frame and badge).
      if (w === "live" && win === "live") {
        const dot = el("span", "live-dot");
        dot.setAttribute("role", "img");
        dot.setAttribute("aria-label", "Live");
        b.append(dot);
      }
      wins.append(b);
    }
    const right = el("div", "head-right");
    const close = button("", "icon", () => options.onClose());
    close.innerHTML = closeIcon;
    close.setAttribute("aria-label", "Close notes");
    right.append(close);
    head.append(left, wins, right);
  };

  /** Dev → Live → Dev: the same tabs, on the other window's records (decision 0036). */
  function switchWindow(w: Workspace) {
    if (w === win || !alive) return;
    win = w;
    panel.classList.toggle("live", w === "live");
    tab = "open";
    statusFilter = "";
    search = "";
    searchBox.value = "";
    selecting = false;
    chosen.clear();
    pinned = false;
    shownNote = undefined;
    shownReport = undefined;
    options.onWindow(w);
    showList();
    renderList();
    void load({ pickFirst: true });
  }

  /** Open, Archived and Sessions, each with its count, in the window shown. */
  const tabs = (counts: { open: number; archived: number; sessions: number }) => {
    const bar = el("div", "tabs");
    bar.setAttribute("role", "tablist");
    const all = [["open", "Open"], ["archived", "Archived"], ["sessions", "Sessions"]] as const;
    for (const [id, label] of all) {
      const b = button("", id === tab ? "tab on" : "tab", () => {
        if (tab === id) return;
        tab = id;
        statusFilter = "";
        selecting = false;
        chosen.clear();
        pinned = false;
        void load({ pickFirst: true });
      });
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(id === tab));
      b.append(el("span", undefined, label), el("span", "tab-count", String(counts[id])));
      bar.append(b);
    }
    return bar;
  };

  /**
   * Fills the list column with this app's notes on the chosen tab. With `pickFirst`, when the note
   * shown isn't in the list, opens the first one on a wide screen, or shows the list on a narrow one.
   */
  async function load(o: { pickFirst?: boolean } = {}) {
    try {
      [open, archived, agents, live] = await Promise.all([api.list(), api.archived(), api.agents().catch(() => agents), api.live().catch(() => live)]);
    } catch (err) {
      if (alive) listBox.replaceChildren(el("div", "failed", (err as Error).message));
      return;
    }
    if (!alive) return;
    // Redraw only when something changed, so a refresh never swaps a row out from under a click.
    const key = JSON.stringify([open, archived, agents?.runs, live]);
    if (key !== lastKey || o.pickFirst) renderList();
    lastKey = key;
    followNote();
    followReport();
    const notes = win === "live" ? shownLive() : shownNotes();
    if (tab !== "sessions" && o.pickFirst && !pinned && !notes.some((n) => n.id === shownId)) {
      const first = notes.find((n) => !("problem" in n && n.problem));
      // Wide enough for the list column beside the note (as the styles decide); else one at a time.
      if (first && panel.clientWidth >= 720) return void showNote(first.id);
      return showList();
    }
    if (tab === "sessions" && o.pickFirst && !pinned) return showList();
  }

  /** The agent sessions on this window's records: notes in Dev, live records (`live:` refs) in Live. */
  const runs = (): RunInfo[] => sessionsIn(agents?.runs ?? [], win);
  const matches = (n: NoteSummary) => matchesSearch(search, [n.id, n.title, n.status, n.page, ...n.tags]);
  /** The notes the tab shows after search; on Open, also the status chip. */
  const shownNotes = () => {
    const all = (tab === "archived" ? archived : open).filter(matches);
    return tab === "open" && statusFilter ? all.filter((n) => n.status === statusFilter) : all;
  };

  const liveMatches = (r: LiveSummary) => matchesSearch(search, liveWords(r));
  /** Live's records on the tab shown, after search; on Open, also the status chip. */
  const shownLive = () => {
    const all = (tab === "archived" ? liveClosed() : liveOpen()).filter(liveMatches);
    return tab === "open" && statusFilter ? all.filter((r) => r.status === statusFilter) : all;
  };

  /** Redraws the list column from what was loaded, without fetching. */
  function renderList() {
    const inLive = win === "live";
    tabsBox.replaceChildren(
      tabs(inLive ? { open: liveOpen().length, archived: liveClosed().length, sessions: runs().length } : { open: open.length, archived: archived.length, sessions: runs().length }),
    );
    const notesTab = tab !== "sessions";
    const unset = inLive && live !== undefined && !liveSet();
    searchBox.hidden = !notesTab || unset;
    searchBox.placeholder = inLive ? "Search reports" : "Search notes";
    searchBox.setAttribute("aria-label", searchBox.placeholder);
    chipsBox.hidden = tab !== "open" || unset;
    chooseBox.hidden = tab !== "open" || unset;
    listBox.replaceChildren();
    sourceBox?.remove();
    if (unset) return renderUnset();
    if (!notesTab) return renderSessions();
    if (inLive) return renderLive();
    if (tab === "open") renderChips();
    const notes = shownNotes();
    for (const id of [...chosen]) if (!open.some((n) => n.id === id && !n.problem)) chosen.delete(id);
    if (notes.length === 0) {
      const none = search || statusFilter ? "No notes match." : tab === "open" ? "No open notes for this app." : "No closed notes for this app.";
      listBox.append(el("div", "empty", none));
    }
    listBox.classList.toggle("selecting", selecting);
    for (const n of notes) {
      const row = button("", "row", () => undefined);
      row.addEventListener("click", (e) => (selecting ? pickRow(n.id, e) : void showNote(n.id)));
      row.dataset.id = n.id;
      const shown = n.needsYou ? "Needs you" : n.status;
      row.append(el("span", "id", n.id), el("span", statusClass(shown), n.problem ? "Can't be read" : shown));
      row.append(el("span", "title", n.problem ? n.problem : n.title));
      const meta = [n.tags.join(", "), n.page, n.replies ? `${n.replies} repl${n.replies === 1 ? "y" : "ies"}` : ""].filter(Boolean).join(" · ");
      if (meta) row.append(el("span", "meta", meta));
      if (n.problem) row.disabled = true;
      listBox.append(row);
    }
    mark();
    showSelection();
  }

  const pickable = (): { id: string }[] => (tab !== "open" ? [] : win === "live" ? shownLive() : shownNotes().filter((n) => !n.problem));

  /** Live before it's set up: what to run on the PC (decision 0036). */
  function renderUnset() {
    const box = el("div", "live-unset");
    box.append(
      el("p", undefined, "Live isn't set up yet. To read the live app's reports here and mark notes in Live, run this in the app's folder on your PC:"),
      el("code", "command", "reviewist live set"),
    );
    listBox.append(box);
  }

  let sourceBox: HTMLElement | undefined;
  /** Live's list: where it reads, then its records like notes (v1.1 step 5, decision 0036). */
  function renderLive() {
    sourceBox = el("div", "live-source");
    if (live?.source) {
      sourceBox.append(el("span", undefined, `Live app: ${live.source.label}`));
      sourceBox.append(button("Refresh", "link", () => void api.live(true).then((l) => ((live = l), renderList()), () => undefined)));
    }
    tabsBox.after(sourceBox);
    if (tab === "open") renderChips();
    if (live?.error) listBox.append(el("div", "failed", live.error));
    for (const id of [...chosen]) if (!liveOpen().some((r) => r.id === id)) chosen.delete(id);
    const reports = shownLive();
    const none = search || statusFilter ? "No reports match." : tab === "open" ? "No open reports from the live app." : "Nothing archived in Live.";
    if (reports.length === 0 && !live?.error) listBox.append(el("div", "empty", none));
    listBox.classList.toggle("selecting", selecting);
    for (const r of reports) {
      const row = liveRow(r);
      row.addEventListener("click", (e) => (selecting ? pickRow(r.id, e) : void showReport(r.id)));
      listBox.append(row);
    }
    mark();
    showSelection();
  }

  /** A click or tap on a row in select mode. */
  function pickRow(id: string, e: MouseEvent) {
    if (dragged) return;
    const ids = pickable().map((n) => n.id);
    if (e.shiftKey && anchorId && ids.includes(anchorId)) {
      const i = ids.indexOf(anchorId), j = ids.indexOf(id);
      if (!(e.ctrlKey || e.metaKey)) chosen.clear();
      for (const r of ids.slice(Math.min(i, j), Math.max(i, j) + 1)) chosen.add(r);
    } else if (e.ctrlKey || e.metaKey || coarse) {
      if (chosen.has(id)) chosen.delete(id);
      else chosen.add(id);
      anchorId = id;
    } else {
      chosen.clear();
      chosen.add(id);
      anchorId = id;
    }
    showSelection();
  }

  /** Marks the selected rows and redraws the select bar, without rebuilding the list. */
  function showSelection() {
    for (const r of listBox.querySelectorAll<HTMLElement>(".row")) {
      const on = selecting && chosen.has(r.dataset.id ?? "");
      r.classList.toggle("selected", on);
      if (selecting) r.setAttribute("aria-selected", String(on));
      else r.removeAttribute("aria-selected");
    }
    if (tab === "open") renderChoose();
  }

  function setSelecting(on: boolean) {
    selecting = on;
    chosen.clear();
    anchorId = undefined;
    listBox.classList.toggle("selecting", on);
    showSelection();
  }

  // Box select: a drag in the list, in select mode, selects the rows it touches.
  let drag: { x: number; y: number; base: Set<string>; box?: HTMLElement } | undefined;
  let dragged = false;
  listBox.addEventListener("pointerdown", (e) => {
    dragged = false;
    if (!selecting || e.button !== 0 || e.pointerType === "touch") return;
    drag = { x: e.clientX, y: e.clientY, base: e.ctrlKey || e.metaKey ? new Set(chosen) : new Set() };
  });
  listBox.addEventListener("pointermove", (e) => {
    if (!drag) return;
    if (!drag.box) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      drag.box = el("div", "select-box");
      listBox.append(drag.box);
      listBox.setPointerCapture(e.pointerId);
    }
    const area = listBox.getBoundingClientRect();
    const x = Math.max(area.left, Math.min(drag.x, e.clientX));
    const y = Math.max(area.top, Math.min(drag.y, e.clientY));
    const w = Math.min(area.right, Math.max(drag.x, e.clientX)) - x;
    const h = Math.min(area.bottom, Math.max(drag.y, e.clientY)) - y;
    Object.assign(drag.box.style, { left: `${x - area.left + listBox.scrollLeft}px`, top: `${y - area.top + listBox.scrollTop}px`, width: `${w}px`, height: `${h}px` });
    chosen.clear();
    for (const id of drag.base) chosen.add(id);
    for (const r of listBox.querySelectorAll<HTMLButtonElement>(".row:not(:disabled)")) {
      const b = r.getBoundingClientRect();
      if (b.bottom > y && b.top < y + h && b.right > x && b.left < x + w) chosen.add(r.dataset.id ?? "");
    }
    showSelection();
  });
  const endDrag = () => {
    if (drag?.box) {
      drag.box.remove();
      dragged = true;
      // The click that ends a drag isn't a click on a row.
      setTimeout(() => (dragged = false), 0);
    }
    drag = undefined;
  };
  listBox.addEventListener("pointerup", endDrag);
  listBox.addEventListener("pointercancel", endDrag);

  // Esc leaves select mode and Ctrl or Cmd+A selects every note shown, unless something is being typed in.
  // On the window, ahead of the overlay's own Esc, which would close the panel.
  const onKey = (e: KeyboardEvent) => {
    if (!selecting || !alive || panel.getRootNode() instanceof Document) return;
    const t = e.composedPath()[0];
    const typing = t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    const root = panel.getRootNode() as ShadowRoot;
    if (e.key === "Escape" && !root.querySelector?.(".rv-lightbox")) {
      e.preventDefault();
      e.stopImmediatePropagation();
      setSelecting(false);
    } else if (!typing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "a") {
      e.preventDefault();
      e.stopImmediatePropagation();
      for (const n of pickable()) chosen.add(n.id);
      showSelection();
    }
  };
  window.addEventListener("keydown", onKey, true);

  // Tab switches Dev and Live (decision 0036), except while typing in a box, where it works as usual.
  const onTab = (e: KeyboardEvent) => {
    if (e.key !== "Tab" || e.ctrlKey || e.metaKey || e.altKey || !alive || panel.getRootNode() instanceof Document) return;
    const t = e.composedPath()[0];
    if (t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
    if ((panel.getRootNode() as ShadowRoot).querySelector?.(".rv-lightbox")) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    switchWindow(win === "dev" ? "live" : "dev");
  };
  window.addEventListener("keydown", onTab, true);

  /** All, then each status with its count among the notes the search leaves. */
  function renderChips() {
    chipsBox.replaceChildren();
    const found: { status: string }[] = win === "live" ? liveOpen().filter(liveMatches) : open.filter(matches);
    const order = win === "live" ? ["New", "In progress", "Ready to check"] : ["New", "In progress", "Ready to check", "Won't do"];
    for (const { status: st, count } of statusChips(found, order, (n) => n.status, statusFilter)) {
      const on = statusFilter === st;
      const chip = button("", on ? "filter-chip on" : "filter-chip", () => {
        statusFilter = on && st ? "" : st;
        pinned = false;
        renderList();
      });
      chip.setAttribute("aria-pressed", String(on));
      chip.append(el("span", undefined, st || "All"), el("span", "n", String(count)));
      chipsBox.append(chip);
    }
  }

  /** At rest: how many notes and Select. In select mode: the count, Select all, Deselect all, Cancel, and Send and Copy prompt. */
  function renderChoose() {
    chooseBox.replaceChildren();
    const notes = pickable();
    if (notes.length === 0 && !selecting) return;
    const line = el("div", "select-line");
    const links = el("div", "select-links");
    const inLive = win === "live";
    const noun = inLive ? "report" : "note";
    line.append(el("span", "chosen-count", selecting ? `${chosen.size} selected` : `${notes.length} ${noun}${notes.length === 1 ? "" : "s"}`), links);
    chooseBox.append(line);
    if (!selecting) return void links.append(button("Select", "link", () => setSelecting(true)));
    // One link in one spot, so the pointer needn't move: Select all, then Deselect all once all are selected.
    const all = notes.length > 0 && notes.every((n) => chosen.has(n.id));
    links.append(
      all
        ? button("Deselect all", "link", () => (chosen.clear(), showSelection()))
        : button("Select all", "link", () => {
            for (const n of notes) chosen.add(n.id);
            showSelection();
          }),
      button("Cancel", "link", () => setSelecting(false)),
    );
    if (!chosen.size) return;
    const ids = [...chosen];
    const fail = (err: unknown) => (listError.textContent = (err as Error).message);
    // The app's default agent, else the PC's, else the first (the panel gets only this app's default).
    const d = agents;
    const appKey = d && Object.keys(d.defaults).find((k) => k !== "");
    const def = d && ((appKey && d.defaults[appKey]) || d.defaults[""] || d.agents[0]?.name);
    const row = el("div", "buttons start");
    if (def) {
      const send = button(`Send to ${def}`, "primary", async () => {
        listError.textContent = "";
        send.disabled = true;
        try {
          const r = inLive ? await api.liveSend(ids, def) : await api.send(ids, def);
          agents = r.data;
          const one = inLive ? `report ${ids[0]}` : ids[0];
          options.toast(ids.length === 1 ? `Sent ${one} to ${def}.` : `Started ${ids.length} ${def} sessions, one per ${noun}.`);
          setSelecting(false);
          renderList();
        } catch (err) {
          fail(err);
          send.disabled = false;
        }
      });
      row.append(send);
    } else row.append(el("span", "tool-hint", "Set up an agent on your PC: reviewist agents add."));
    row.append(
      button("Copy prompt", "", async () => {
        listError.textContent = "";
        try {
          await navigator.clipboard.writeText((inLive ? await api.livePrompt(ids) : await api.prompt(ids)).prompt);
          options.toast("Prompt copied.");
        } catch (err) {
          fail(err);
        }
      }),
    );
    chooseBox.append(row);
  }

  /** This app's agent sessions, newest first, with Stop and Open in Claude. */
  function renderSessions() {
    const list = [...runs()].sort((a, b) => b.id - a.id);
    if (list.length === 0) listBox.append(el("div", "empty", win === "live" ? "No agent sessions on Live yet." : "No agent sessions for this app yet."));
    const fail = (err: unknown) => (listError.textContent = (err as Error).message);
    const after = (d: AgentsData) => ((agents = d), renderList());
    for (const r of list) {
      const item = el("div", "session-row");
      const top = el("div", "top");
      top.append(el("span", "who", `${r.agent} · ${r.notes.map(itemName).join(", ")}`), el("span", `run-state r-${r.state}`, runLabels[r.state]));
      item.append(top);
      const sub = [when(r.startedAt), r.detail].filter(Boolean).join(" · ");
      item.append(el("div", "sub", sub));
      const row = el("div", "buttons start");
      for (const id of r.notes) {
        const report = id.startsWith("live:") ? id.slice(5) : undefined;
        const closed = report !== undefined && live?.reports.some((x) => x.id === report && isClosed(x));
        row.append(button(itemName(id), "link", () => ((tab = closed ? "archived" : "open"), (pinned = true), renderList(), void (report === undefined ? showNote(id) : showReport(report)))));
      }
      if (r.canStop) row.append(button("Stop", "", () => void api.stopRun(r.id).then(after, fail)));
      if (r.canOpen) row.append(button("Open in Claude", "", () => void api.openRun(r.id).then((x) => (options.toast(x.opened ? "Opened on the PC." : `Run on the PC: ${x.command}`), after(x.data)), fail)));
      item.append(row);
      listBox.append(item);
    }
  }

  /** The release on offer, unless this version was dismissed on this device. */
  async function loadNotice() {
    let u;
    try {
      u = await api.updates();
    } catch {
      return;
    }
    const offer = u.available;
    if (!alive || !offer || u.install !== "release" || dismissed() === offer.version) return;
    notice.replaceChildren(el("span", "text", `Reviewist ${offer.version} is out. To install it, run reviewist update --install on your PC.`));
    if (offer.page) {
      const a = el("a", "link", "What's new");
      a.href = offer.page;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      notice.append(a);
    }
    const x = button("", "icon", () => {
      try {
        localStorage.setItem(noticeKey, offer.version);
      } catch {
        // Private browsing: it shows again next time.
      }
      notice.hidden = true;
    });
    x.innerHTML = closeIcon;
    x.setAttribute("aria-label", "Hide this notice");
    notice.append(x);
    notice.hidden = false;
  }

  /** What the open note last showed, to notice an agent's reply or a new status (v1.1 step 4). */
  let shownSign = "";
  const signOf = (n: Pick<NoteSummary, "status" | "replies" | "needsYou">) => `${n.status}|${n.replies}|${n.needsYou}`;
  /** The open note's session line at the end of its chat: live progress while it works. */
  let progressBox: HTMLElement | undefined;
  let shownNote: NoteView | undefined;

  /** Brings the open note up to date as its session works: new replies, status and progress. */
  function followNote() {
    if (!shownNote || shownId !== shownNote.id) return;
    showProgress(shownNote);
    const now = (shownNote.archived ? archived : open).find((x) => x.id === shownNote?.id);
    if (!now || signOf(now) === shownSign) return;
    const t = turn;
    void api.get(now.id).then(
      (v) => {
        if (alive && t === turn && shownId === v.id) render(v);
      },
      () => undefined,
    );
  }

  /** "Claude is working · last activity" while the note's (or report's) latest session works; nothing otherwise. */
  function showProgress(n: { id: string }, ref = n.id) {
    if (!progressBox) return;
    const run = runs().filter((r) => r.notes.includes(ref)).sort((a, b) => b.id - a.id)[0];
    const live = run && (run.state === "working" || run.state === "queued" || run.state === "waiting");
    const text = !live ? "" : run.state === "queued" ? `${run.agent} is queued · starts when a session is free` : run.state === "waiting" ? `${run.agent} is waiting on the PC${run.detail ? ` · ${run.detail}` : ""}` : `${run.agent} is working${run.detail ? ` · ${run.detail}` : ""}`;
    if ((progressBox.textContent ?? "") === text) return;
    progressBox.replaceChildren();
    if (text) progressBox.append(el("span", "amber-dot"), el("span", undefined, text));
  }

  /** Highlights the open note's row. */
  const mark = () => {
    for (const r of side.querySelectorAll<HTMLElement>(".row")) r.classList.toggle("on", r.dataset.id === shownId);
  };

  /** No note open: the list alone, with "Choose a note" beside it on a wide screen. */
  function showList() {
    turn++;
    listError.textContent = "";
    shownId = undefined;
    header();
    mark();
    note.replaceChildren(el("div", "empty", "Choose a note."));
  }

  /** The shown report, to notice its agent's reply or a new status. */
  let shownReport: LiveView | undefined;
  let reportSign = "";
  const reportSignOf = (r: Pick<LiveSummary, "status" | "replies" | "needsYou">) => `${r.status}|${r.replies}|${r.needsYou}`;

  function followReport() {
    if (win !== "live" || !shownReport || shownId !== shownReport.id) return;
    showProgress(shownReport, `live:${shownReport.id}`);
    const now = live?.reports.find((r) => r.id === shownReport?.id);
    if (!now || reportSignOf(now) === reportSign) return;
    const t = turn;
    void api.liveGet(now.id).then(
      (v) => {
        if (alive && t === turn && shownId === v.id && win === "live") drawReport(v);
      },
      () => undefined,
    );
  }

  async function showReport(id: string) {
    const t = ++turn;
    shownId = id;
    shownNote = undefined;
    header();
    mark();
    note.replaceChildren(el("div", "loading", "Loading…"));
    note.scrollTop = 0;
    let v: LiveView;
    try {
      v = await api.liveGet(id);
    } catch (err) {
      if (alive && t === turn) note.replaceChildren(el("div", "failed", (err as Error).message));
      return;
    }
    if (!alive || t !== turn) return;
    drawReport(v);
  }

  function drawReport(v: LiveView) {
    const root = panel.getRootNode() as ShadowRoot;
    const draft = shownReport?.id === v.id ? draftOf(note, root.activeElement ?? null) : undefined;
    const r = renderReport(v, {
      toast: options.toast,
      agents: () => agents,
      changed: (back) => {
        drawReport(back);
        void api.live(true).then((l) => ((live = l), renderList()), () => undefined);
      },
      sent: (d) => ((agents = d), renderList(), shownReport && showProgress(shownReport, `live:${shownReport.id}`)),
      moved: (back, how) => {
        options.toast(how === "archive" ? `Archived report ${back.id}. Its user sees Fixed.` : `Report ${back.id} is New again.`);
        if (how === "reopen") tab = "open";
        else pinned = false;
        drawReport(back);
        void api.live(true).then((l) => ((live = l), renderList(), how === "archive" && void load({ pickFirst: true })), () => undefined);
      },
      draft,
    });
    const keep = note.scrollTop;
    const same = shownReport?.id === v.id;
    note.replaceChildren(r.element);
    if (same) note.scrollTop = keep;
    shownReport = v;
    reportSign = reportSignOf(v);
    progressBox = r.progress;
    showProgress(v, `live:${v.id}`);
    if (draft?.focused) r.text.focus();
  }

  async function showNote(id: string) {
    if (win === "live") return showReport(id);
    shownReport = undefined;
    const t = ++turn;
    shownId = id;
    header();
    mark();
    note.replaceChildren(el("div", "loading", "Loading…"));
    note.scrollTop = 0;
    let n: NoteView;
    try {
      n = await api.get(id);
    } catch (err) {
      if (alive && t === turn) note.replaceChildren(el("div", "failed", (err as Error).message));
      return;
    }
    if (!alive || t !== turn) return;
    render(n);
  }

  function render(n: NoteView) {
    const d = el("div", "detail");
    d.append(el("h3", undefined, n.title));
    const line = el("div", "line");
    line.append(n.needsYou ? el("span", statusClass("Needs you"), "Needs you") : el("span", statusClass(n.status), n.status));
    if (n.outdated) line.append(el("span", "chip outdated", "May be outdated"));
    for (const t of n.tags) line.append(el("span", "chip", t));
    d.append(line);
    const where = [n.page && `Page ${n.page}`, n.device, n.appVersion && `version ${n.appVersion}`].filter(Boolean).join(" · ");
    if (where) d.append(el("div", "line", where));
    d.append(el("div", "text", n.text));
    if (n.screenshot) {
      const img = el("img");
      img.src = api.screenshot(n.id);
      img.alt = `Screenshot of ${n.id}`;
      img.loading = "lazy";
      img.addEventListener("click", () => showPicture(img.getRootNode() as ShadowRoot, img.src, img.alt));
      d.append(img);
    }
    if (n.codeLocation) d.append(el("pre", undefined, n.codeLocation));

    // The replies as a chat with the note's agent (v1.1 step 4), ending with its live progress.
    const list = el("div", "replies");
    const agentName = n.replyList.find((r) => r.author === "agent")?.by;
    if (agentName) list.append(el("div", "chat-title", `Chat with ${agentName}`));
    const lastAsks = n.needsYou ? n.replyList.length - 1 : -1;
    {
      n.replyList.forEach((r, i) => {
        const item = el("div", `reply${r.author === "agent" ? " agent" : r.author === "user" ? " user" : " mine"}${i === lastAsks ? " asks" : ""}`);
        const by = el("div", "by");
        by.append(el("span", "name", r.by));
        if (r.author === "agent") by.append(el("span", "chip", "agent"));
        by.append(el("span", undefined, when(r.at)));
        item.append(by, el("div", "body", r.text));
        if (i === lastAsks) {
          const waits = el("div", "waits");
          waits.append(el("span", "amber-dot"), el("span", undefined, "Waiting for your OK"));
          item.append(waits);
        }
        if (r.screenshots?.length) {
          const shots = el("div", "shots");
          for (const s of r.screenshots) {
            const fig = el("figure");
            const img = el("img");
            img.src = api.screenshot(n.id, s.file);
            img.alt = `${s.caption}, from ${r.by}`;
            img.loading = "lazy";
            img.addEventListener("click", () => showPicture(img.getRootNode() as ShadowRoot, img.src, img.alt));
            fig.append(el("figcaption", undefined, s.caption), img);
            shots.append(fig);
          }
          item.append(shots);
        }
        const a = r.addition;
        if (a) {
          const added = el("div", "added");
          const head = el("div", "added-head");
          head.append(el("span", undefined, a.page ? `Added mark · ${a.page}` : "Added mark"));
          if (a.mark && !n.archived) head.append(button("Show me", "link", () => options.showMe({ ...n, page: a.page, mark: a.mark, screenshot: false })));
          added.append(head);
          if (a.screenshot) {
            const img = el("img");
            img.src = api.screenshot(n.id, a.screenshot);
            img.alt = `Screenshot added to ${n.id}`;
            img.loading = "lazy";
            img.addEventListener("click", () => showPicture(img.getRootNode() as ShadowRoot, img.src, img.alt));
            added.append(img);
          }
          if (a.codeLocation) added.append(el("pre", undefined, a.codeLocation));
          item.append(added);
        }
        list.append(item);
      });
    }
    progressBox = el("div", "progress");
    progressBox.setAttribute("role", "status");
    list.append(progressBox);
    d.append(list);

    // A draft survives the note being redrawn as its session replies.
    const draft = shownNote?.id === n.id ? (note.querySelector<HTMLTextAreaElement>("textarea.reply-text")?.value ?? "") : "";
    const hadFocus = shownNote?.id === n.id && note.querySelector("textarea.reply-text") === (panel.getRootNode() as ShadowRoot).activeElement;
    const text = el("textarea", "reply-text");
    text.value = draft;
    text.placeholder = n.archived ? "Why reopen it?" : n.needsYou ? `Reply to ${agentName ?? "the agent"}, or OK its plan` : "Reply";
    text.setAttribute("aria-label", n.archived ? "Why reopen it" : "Reply");
    const error = el("div", "error");
    const canReopen = n.archived || n.status === "Ready to check" || n.status === "Won't do";
    const busy = (on: boolean) => {
      for (const b of [...actions.querySelectorAll("button"), ...buttons.querySelectorAll("button")]) b.disabled = on || ((b.dataset.needsText === "1") && text.value.trim() === "");
    };
    const run = async (work: () => Promise<void>) => {
      error.textContent = "";
      busy(true);
      try {
        await work();
      } catch (err) {
        error.textContent = (err as Error).message;
        busy(false);
      }
    };
    const send = (words: string) =>
      void run(async () => {
        text.value = "";
        const back = await api.reply(n.id, words);
        render(back);
        options.toast(n.needsYou ? `Sent to ${agentName ?? "the agent"}.` : "Reply saved.");
        void load();
      });
    const reply = button("Reply", n.needsYou ? "" : "primary", () => send(text.value));
    reply.dataset.needsText = "1";
    // An agent waits for an OK on its plan: one tap answers (v1.1 step 4).
    const ok = n.needsYou && !n.archived ? button("OK, go ahead", "primary", () => send("OK, go ahead.")) : undefined;
    const buttons = el("div", "buttons");
    // Status, Show me and Close note in a row of their own, above the agents and the reply box.
    const actions = el("div", "buttons start");
    if (ok) buttons.append(ok);
    if (!n.archived) buttons.append(reply);
    if (canReopen) {
      const reopen = button("Reopen", n.archived ? "primary" : "", () =>
        void run(async () => {
          const back = await api.reopen(n.id, text.value);
          // A closed note comes back to the open list.
          if (n.archived) tab = "open";
          render(back);
          options.toast(`${n.id} is New again.`);
          void load();
        }),
      );
      reopen.dataset.needsText = "1";
      reopen.title = "Sends it back to New. Write why in the reply box first.";
      buttons.append(reopen);
    }
    if (!n.archived) actions.append(
      button("Show me", "", () => options.showMe(n)),
      button("Close note", "", () =>
        void run(async () => {
          await api.close(n.id);
          options.toast(`Closed ${n.id}.`);
          pinned = false;
          await load({ pickFirst: true });
        }),
      ),
    );
    text.addEventListener("input", () => busy(false));
    // Enter sends the reply (a disabled Reply, with no text or while sending, does nothing).
    if (!n.archived) enterSends(text, () => reply.click());
    // The full inbox's actions too (decision 0017): status, agents and a GitHub issue.
    const changed = (v: NoteView) => (render(v), void load());
    if (!n.archived) actions.prepend(statusMenu(n, { toast: options.toast, changed }, (work) => void run(work)));
    if (actions.childElementCount) d.append(actions);
    d.append(noteTools(n, { toast: options.toast, changed }), text, buttons, error);
    if (!n.archived && !matchMedia("(pointer: coarse)").matches) d.append(el("div", "keys", `${enterHint} · Space adds a new mark to this note`));
    if (canReopen) d.append(el("div", "line", n.archived ? "Write why, then Reopen. It goes back to New." : "To reopen, write why in the reply box."));
    const keep = note.scrollTop;
    const same = shownNote?.id === n.id;
    note.replaceChildren(d);
    if (same) note.scrollTop = keep;
    shownNote = n;
    shownSign = signOf(n);
    showProgress(n);
    if (hadFocus) text.focus();
    busy(false);
  }

  note.append(el("div", "loading", "Loading…"));
  listBox.append(el("div", "loading", "Loading…"));
  header();
  void load({ pickFirst: true });
  void loadNotice();
  // Hand edits, agents and other devices change notes: refresh the list every few seconds while it shows.
  const timer = setInterval(() => {
    if (alive && document.visibilityState === "visible") void load();
  }, 4000);
  return {
    element: panel,
    openNote: (id) => {
      pinned = true;
      void showNote(id);
    },
    noteId: () => (win === "live" ? undefined : shownId),
    window: () => win,
    hasDraft: () => !!note.querySelector(".issue-form") || [...note.querySelectorAll("textarea")].some((t) => t.value.trim() !== ""),
    stop() {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keydown", onTab, true);
    },
  };
}
