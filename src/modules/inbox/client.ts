/**
 * The inbox's browser code inside the overlay: the notes panel for this app, and Show me.
 * Bundled into the overlay script. Since decision 0018 the panel is the only inbox.
 */
import { type Anchor, dropClosing, grow, placePopover, shrink } from "../../core/client/popover.ts";
import { api } from "./client/api.ts";
import { badgeTracker, type BadgeState } from "./client/badge.ts";
import { makePanel, type Panel } from "./client/panel.ts";
import { showMark, type Shown } from "./client/show.ts";
import { notesStyles } from "./client/styles.ts";
import { appApi, showKey } from "./paths.ts";
import type { Workspace } from "./shared.ts";
import type { NoteView } from "./types.ts";

export type { Anchor, BadgeState, Workspace };

/** Where a note marked in Live is sent: through Reviewist to the live app (decision 0036). */
export const liveNotePath = `${appApi}live/new`;

export type NotesUi = {
  /** Opens the list of this app's open notes, growing out of `anchor`, on note `id` if given. */
  open(anchor: Anchor, id?: string): void;
  close(): void;
  isOpen(): boolean;
  /** The list is open with something typed in it and not yet sent. */
  hasDraft(): boolean;
  /** The note open in the list, if one is. */
  openNoteId(): string | undefined;
  /** Shows a note's mark if Show me opened this page. Call once the overlay has started. */
  showPending(): void;
  /** What the button shows: the session's open notes and whether one changed. Undefined when it can't be read. */
  badge(): Promise<BadgeState | undefined>;
  /** The panel's window, Dev or Live: where a new mark is saved. */
  workspace(): Workspace;
};

/** The page and query a note was made on, without the part after #. */
const pageOf = (p: string) => p.split("#")[0];

export function notesUi(root: ShadowRoot, options: { app: string; appName: string; toast(text: string): void; onBadge(state: BadgeState): void }): NotesUi {
  const tracker = badgeTracker(options.app);
  const style = document.createElement("style");
  style.textContent = notesStyles;
  root.append(style);
  let panel: Panel | undefined;
  let shown: Shown | undefined;
  let anchor: Anchor | undefined;
  /** The window last shown, from the PC; and one just chosen here, until the PC has saved it. */
  let workspace: Workspace = "dev";
  let choosing: Workspace | undefined;
  let last: BadgeState | undefined;

  /**
   * Like a popover on the button that opened it: grows out of it and shrinks back into it.
   * A third of the screen wide (at least 320 px) and 70% of its height, as far as there's room:
   * the list in a column with the open note beside it when that fits (the owner, 2026-12-14).
   */
  const place = () =>
    panel && anchor && placePopover(panel.element, anchor, { width: Math.max(320, Math.round(window.innerWidth / 3)), height: Math.round(window.innerHeight * 0.7) });
  window.addEventListener("resize", () => void place());

  const close = () => {
    const p = panel;
    panel = undefined;
    if (!p) return;
    p.stop();
    shrink(p.element);
    // What was in the list has been seen; replies made there don't raise the dot.
    void badge(true);
  };
  const badge = async (listOpen = false) => {
    try {
      const state = tracker.update(await api.badge(), listOpen || panel !== undefined);
      state.workspace = choosing ?? state.workspace;
      workspace = state.workspace;
      last = state;
      options.onBadge(state);
      return state;
    } catch {
      return undefined;
    }
  };
  const open = (from: Anchor | undefined, id?: string) => {
    shown?.remove();
    shown = undefined;
    if (from) anchor = from;
    if (!panel) {
      dropClosing(root);
      panel = makePanel({ appName: options.appName, window: workspace, onWindow: chooseWindow, toast: options.toast, showMe, onClose: close });
      root.append(panel.element);
      place();
      grow(panel.element);
      void badge(true);
    }
    if (id) panel.openNote(id);
  };

  /** Another window in the panel: the badge shows it at once, and the PC remembers it. */
  function chooseWindow(w: Workspace) {
    workspace = w;
    choosing = w;
    if (last) options.onBadge((last = { ...last, workspace: w }));
    void api.setWindow(w).then(
      () => {
        if (choosing === w) choosing = undefined;
        void badge(true);
      },
      () => undefined,
    );
  }

  function show(note: NoteView) {
    close();
    shown?.remove();
    shown = showMark(root, note, { onOpen: () => open(undefined, note.id), onDone: () => (shown = undefined) });
  }

  /** On this page, show it now; on another, go there and show it when it loads. */
  function showMe(note: NoteView) {
    const here = location.pathname + location.search;
    if (!note.page || pageOf(note.page) === here) return show(note);
    try {
      sessionStorage.setItem(showKey, note.id);
    } catch {
      // Without storage the page still opens; the mark just isn't drawn.
    }
    location.assign(note.page.startsWith("/") && !note.page.startsWith("//") ? note.page : "/");
  }

  return {
    open: (from, id) => open(from, id),
    close,
    isOpen: () => panel !== undefined,
    hasDraft: () => panel?.hasDraft() ?? false,
    openNoteId: () => panel?.noteId(),
    badge: () => badge(),
    workspace: () => panel?.window() ?? workspace,
    showPending() {
      let id: string | null = null;
      try {
        id = sessionStorage.getItem(showKey);
        sessionStorage.removeItem(showKey);
      } catch {
        return;
      }
      if (!id) return;
      const start = () =>
        api.get(id).then(show, (err: Error) => options.toast(`Couldn't show ${id}: ${err.message}`));
      if (document.readyState === "complete") void start();
      else window.addEventListener("load", () => void start(), { once: true });
    },
  };
}
