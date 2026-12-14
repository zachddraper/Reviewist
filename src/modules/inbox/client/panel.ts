/**
 * The notes list in the app's pages: this app's open notes, each with Reply, Show me, Close
 * and Reopen, and its closed notes under Archived, which can be reopened. Everything else is
 * in the inbox on the PC.
 */
import { showPicture } from "../../../core/client/lightbox.ts";
import type { NoteSummary, NoteView } from "../types.ts";
import { api } from "./api.ts";
import { button, closeIcon, el, statusClass } from "./dom.ts";
import { noteTools, statusMenu } from "./tools.ts";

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
  stop(): void;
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
  panel.append(head, body);
  let alive = true;
  let tab: "open" | "archived" = "open";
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

  /** Open and Archived, each with its count. */
  const tabs = (counts: { open: number; archived: number }) => {
    const bar = el("div", "tabs");
    bar.setAttribute("role", "tablist");
    for (const [id, label] of [["open", "Open"], ["archived", "Archived"]] as const) {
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
    let open: NoteSummary[];
    let archived: NoteSummary[];
    try {
      [open, archived] = await Promise.all([api.list(), api.archived()]);
    } catch (err) {
      if (alive) side.replaceChildren(el("div", "failed", (err as Error).message));
      return;
    }
    if (!alive) return;
    const notes = tab === "open" ? open : archived;
    side.replaceChildren(tabs({ open: open.length, archived: archived.length }));
    if (notes.length === 0) side.append(el("div", "empty", tab === "open" ? "No open notes for this app." : "No closed notes for this app."));
    for (const n of notes) {
      const row = button("", "row", () => void showNote(n.id));
      row.dataset.id = n.id;
      row.append(el("span", "id", n.id), el("span", statusClass(n.status), n.problem ? "Can't be read" : n.status));
      row.append(el("span", "title", n.problem ? n.problem : n.title));
      const meta = [n.tags.join(", "), n.page, n.replies ? `${n.replies} repl${n.replies === 1 ? "y" : "ies"}` : ""].filter(Boolean).join(" · ");
      if (meta) row.append(el("span", "meta", meta));
      if (n.problem) row.disabled = true;
      side.append(row);
    }
    if (o.pickFirst && !pinned && !notes.some((n) => n.id === shownId)) {
      const first = notes.find((n) => !n.problem);
      // Wide enough for the list column beside the note (as the styles decide); else one at a time.
      if (first && panel.clientWidth >= 720) return void showNote(first.id);
      return showList();
    }
    mark();
  }

  /** Highlights the open note's row. */
  const mark = () => {
    for (const r of side.querySelectorAll<HTMLElement>(".row")) r.classList.toggle("on", r.dataset.id === shownId);
  };

  /** No note open: the list alone, with "Choose a note" beside it on a wide screen. */
  function showList() {
    turn++;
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
  side.append(el("div", "loading", "Loading…"));
  header();
  void load({ pickFirst: true });
  return {
    element: panel,
    openNote: (id) => {
      pinned = true;
      void showNote(id);
    },
    noteId: () => shownId,
    stop() {
      alive = false;
    },
  };
}
