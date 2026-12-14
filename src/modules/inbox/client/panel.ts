/**
 * The notes panel in the app's pages: this app's open notes, with search, status chips and
 * checkboxes to send several to an agent; its closed notes under Archived, which can be reopened;
 * and its agent sessions. Since decision 0018 it is the only inbox. Setting up agents, installing
 * updates and clearing the archive are commands on the PC.
 */
import { showPicture } from "../../../core/client/lightbox.ts";
import type { AgentsData, RunInfo } from "../../agents/client.ts";
import type { NoteSummary, NoteView } from "../types.ts";
import { api } from "./api.ts";
import { button, closeIcon, el, statusClass } from "./dom.ts";
import { noteTools, runLabels, statusMenu } from "./tools.ts";

export type PanelOptions = {
  appName: string;
  toast(text: string): void;
  /** Show me for a note on this page or another. */
  showMe(note: NoteView): void;
  onClose(): void;
};

/** `stop` ends its loading; whoever placed the element removes it. */
export type Panel = {
  element: HTMLElement;
  openNote(id: string): void;
  /** The note shown, or undefined while the list is. */
  noteId(): string | undefined;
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
  let tab: "open" | "archived" | "sessions" = "open";
  let search = "";
  let statusFilter = "";
  /** Notes chosen with their checkboxes, for Send or Copy prompt. */
  const chosen = new Set<string>();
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

  /** The app's name, or on a narrow screen with a note open, Back and the note's ID. */
  const header = () => {
    head.replaceChildren();
    const reading = shownId !== undefined;
    // Container queries can't style the panel itself, so its parts carry the class.
    for (const e of [head, split]) e.classList.toggle("reading", reading);
    if (reading) head.append(button(tab === "archived" ? "‹ Archived" : "‹ Notes", "back", () => showList()));
    head.append(el("strong", "t-app", `Notes · ${options.appName}`));
    if (reading) head.append(el("strong", "t-note", shownId));
    const close = button("", "icon", () => options.onClose());
    close.innerHTML = closeIcon;
    close.setAttribute("aria-label", "Close notes");
    head.append(close);
  };

  /** Open, Archived and Sessions, each with its count. */
  const tabs = (counts: { open: number; archived: number; sessions: number }) => {
    const bar = el("div", "tabs");
    bar.setAttribute("role", "tablist");
    for (const [id, label] of [["open", "Open"], ["archived", "Archived"], ["sessions", "Sessions"]] as const) {
      const b = button("", id === tab ? "tab on" : "tab", () => {
        if (tab === id) return;
        tab = id;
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
      [open, archived, agents] = await Promise.all([api.list(), api.archived(), api.agents().catch(() => agents)]);
    } catch (err) {
      if (alive) listBox.replaceChildren(el("div", "failed", (err as Error).message));
      return;
    }
    if (!alive) return;
    // Redraw only when something changed, so a refresh never swaps a row out from under a click.
    const key = JSON.stringify([open, archived, agents?.runs]);
    if (key !== lastKey || o.pickFirst) renderList();
    lastKey = key;
    const notes = shownNotes();
    if (tab !== "sessions" && o.pickFirst && !pinned && !notes.some((n) => n.id === shownId)) {
      const first = notes.find((n) => !n.problem);
      // Wide enough for the list column beside the note (as the styles decide); else one at a time.
      if (first && panel.clientWidth >= 720) return void showNote(first.id);
      return showList();
    }
    if (tab === "sessions" && o.pickFirst && !pinned) return showList();
  }

  const runs = (): RunInfo[] => agents?.runs ?? [];
  const matches = (n: NoteSummary) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [n.id, n.title, n.status, n.page ?? "", ...n.tags].some((v) => v.toLowerCase().includes(q));
  };
  /** The notes the tab shows after search; on Open, also the status chip. */
  const shownNotes = () => {
    const all = (tab === "archived" ? archived : open).filter(matches);
    return tab === "open" && statusFilter ? all.filter((n) => n.status === statusFilter) : all;
  };

  /** Redraws the list column from what was loaded, without fetching. */
  function renderList() {
    tabsBox.replaceChildren(tabs({ open: open.length, archived: archived.length, sessions: runs().length }));
    const notesTab = tab !== "sessions";
    searchBox.hidden = !notesTab;
    chipsBox.hidden = tab !== "open";
    chooseBox.hidden = tab !== "open";
    listBox.replaceChildren();
    if (!notesTab) return renderSessions();
    if (tab === "open") renderChips();
    const notes = shownNotes();
    for (const id of [...chosen]) if (!open.some((n) => n.id === id && !n.problem)) chosen.delete(id);
    if (tab === "open") renderChoose(notes);
    if (notes.length === 0) {
      const none = search || statusFilter ? "No notes match." : tab === "open" ? "No open notes for this app." : "No closed notes for this app.";
      listBox.append(el("div", "empty", none));
    }
    for (const n of notes) {
      const row = button("", "row", () => void showNote(n.id));
      row.dataset.id = n.id;
      row.append(el("span", "id", n.id), el("span", statusClass(n.status), n.problem ? "Can't be read" : n.status));
      row.append(el("span", "title", n.problem ? n.problem : n.title));
      const meta = [n.tags.join(", "), n.page, n.replies ? `${n.replies} repl${n.replies === 1 ? "y" : "ies"}` : ""].filter(Boolean).join(" · ");
      if (meta) row.append(el("span", "meta", meta));
      if (n.problem) row.disabled = true;
      if (tab !== "open") {
        listBox.append(row);
        continue;
      }
      const item = el("div", "item");
      const box = el("input", "pick");
      box.type = "checkbox";
      box.checked = chosen.has(n.id);
      box.disabled = !!n.problem;
      box.setAttribute("aria-label", `Choose ${n.id}`);
      box.addEventListener("change", () => {
        if (box.checked) chosen.add(n.id);
        else chosen.delete(n.id);
        renderChoose(shownNotes());
      });
      item.append(box, row);
      listBox.append(item);
    }
    mark();
  }

  /** All, then each status with its count among the notes the search leaves. */
  function renderChips() {
    chipsBox.replaceChildren();
    const found = open.filter(matches);
    const order = ["New", "In progress", "Ready to check", "Won't do"];
    const counts = order.map((st) => [st, found.filter((n) => n.status === st).length] as const).filter(([st, c]) => c > 0 || st === statusFilter);
    for (const [st, count] of [["", found.length] as const, ...counts]) {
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

  /** Choose every note shown, and with some chosen: Send to the agent, Copy prompt and Clear. */
  function renderChoose(notes: NoteSummary[]) {
    chooseBox.replaceChildren();
    const pickable = notes.filter((n) => !n.problem);
    if (pickable.length === 0) return;
    const all = el("input", "pick");
    all.type = "checkbox";
    all.checked = pickable.every((n) => chosen.has(n.id));
    all.setAttribute("aria-label", "Choose every note shown");
    all.addEventListener("change", () => {
      for (const n of pickable) {
        if (all.checked) chosen.add(n.id);
        else chosen.delete(n.id);
      }
      renderList();
    });
    chooseBox.append(all, el("span", "chosen-count", chosen.size ? `${chosen.size} chosen` : `${pickable.length} note${pickable.length === 1 ? "" : "s"}`));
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
          const r = await api.send(ids, def);
          agents = r.data;
          chosen.clear();
          options.toast(`Sent ${ids.length} note${ids.length === 1 ? "" : "s"} to ${def}.`);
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
          await navigator.clipboard.writeText((await api.prompt(ids)).prompt);
          options.toast("Prompt copied.");
        } catch (err) {
          fail(err);
        }
      }),
      button("Clear", "plain", () => (chosen.clear(), renderList())),
    );
    chooseBox.append(row);
  }

  /** This app's agent sessions, newest first, with Stop and Open in Claude. */
  function renderSessions() {
    const list = [...runs()].sort((a, b) => b.id - a.id);
    if (list.length === 0) listBox.append(el("div", "empty", "No agent sessions for this app yet."));
    const fail = (err: unknown) => (listError.textContent = (err as Error).message);
    const after = (d: AgentsData) => ((agents = d), renderList());
    for (const r of list) {
      const item = el("div", "session-row");
      const top = el("div", "top");
      top.append(el("span", "who", `${r.agent} · ${r.notes.join(", ")}`), el("span", `run-state r-${r.state}`, runLabels[r.state]));
      item.append(top);
      const sub = [when(r.startedAt), r.detail].filter(Boolean).join(" · ");
      item.append(el("div", "sub", sub));
      const row = el("div", "buttons start");
      for (const id of r.notes) row.append(button(id, "link", () => ((tab = "open"), (pinned = true), renderList(), void showNote(id))));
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

  async function showNote(id: string) {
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
    line.append(el("span", statusClass(n.status), n.status));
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

    if (n.replyList.length) {
      const list = el("div", "replies");
      for (const r of n.replyList) {
        const item = el("div", "reply");
        item.append(el("div", "by", `${r.by} · ${when(r.at)}`), el("div", "body", r.text));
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
      }
      d.append(list);
    }

    const text = el("textarea");
    text.placeholder = n.archived ? "Why reopen it?" : "Reply";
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
    const reply = button("Reply", "primary", () =>
      void run(async () => {
        render(await api.reply(n.id, text.value));
        options.toast("Reply saved.");
        void load();
      }),
    );
    reply.dataset.needsText = "1";
    const buttons = el("div", "buttons");
    // Status, Show me and Close note in a row of their own, above the agents and the reply box.
    const actions = el("div", "buttons start");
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
    // The full inbox's actions too (decision 0017): status, agents and a GitHub issue.
    const changed = (v: NoteView) => (render(v), void load());
    if (!n.archived) actions.prepend(statusMenu(n, { toast: options.toast, changed }, (work) => void run(work)));
    if (actions.childElementCount) d.append(actions);
    d.append(noteTools(n, { toast: options.toast, changed }), text, buttons, error);
    if (!n.archived && !matchMedia("(pointer: coarse)").matches) d.append(el("div", "keys", "Space adds a new mark to this note"));
    if (canReopen) d.append(el("div", "line", n.archived ? "Write why, then Reopen. It goes back to New." : "To reopen, write why in the reply box."));
    note.replaceChildren(d);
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
    noteId: () => shownId,
    hasDraft: () => !!note.querySelector(".issue-form") || [...note.querySelectorAll("textarea")].some((t) => t.value.trim() !== ""),
    stop() {
      alive = false;
      clearInterval(timer);
    },
  };
}
