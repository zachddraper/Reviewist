/**
 * The inbox's browser code inside the overlay: the notes list for this app, and Show me.
 * Bundled into the overlay script; the full inbox page on the PC is in client/page/.
 */
import { showKey } from "./paths.ts";
import type { NoteView } from "./types.ts";
import { api } from "./client/api.ts";
import { makePanel, type Panel } from "./client/panel.ts";
import { showMark, type Shown } from "./client/show.ts";
import { notesStyles } from "./client/styles.ts";

export type NotesUi = {
  /** Opens the list of this app's open notes. */
  open(): void;
  close(): void;
  isOpen(): boolean;
  /** Shows a note's mark if Show me opened this page. Call once the overlay has started. */
  showPending(): void;
};

/** The page and query a note was made on, without the part after #. */
const pageOf = (p: string) => p.split("#")[0];

export function notesUi(root: ShadowRoot, options: { appName: string; toast(text: string): void }): NotesUi {
  const style = document.createElement("style");
  style.textContent = notesStyles;
  root.append(style);
  let panel: Panel | undefined;
  let shown: Shown | undefined;

  const close = () => {
    panel?.remove();
    panel = undefined;
  };
  const open = (id?: string) => {
    shown?.remove();
    shown = undefined;
    if (!panel) {
      panel = makePanel({ appName: options.appName, toast: options.toast, showMe, onClose: close });
      root.append(panel.element);
    }
    if (id) panel.openNote(id);
  };

  function show(note: NoteView) {
    close();
    shown?.remove();
    shown = showMark(root, note, { onOpen: () => open(note.id), onDone: () => (shown = undefined) });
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
    open: () => open(),
    close,
    isOpen: () => panel !== undefined,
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
