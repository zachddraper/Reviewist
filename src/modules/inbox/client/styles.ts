import { menuTheme } from "../../../core/client/theme.ts";

/** Styles for the notes list and Show me, inside the overlay's shadow root: the Next.js dev tools menu's look (core/client/theme.ts). */
export const notesStyles = `
${menuTheme}
.panel { position: fixed; top: 9px; left: 9px; right: 9px; bottom: 9px;
  background: var(--rv-bg); color: var(--rv-text); border-radius: 12px; border: 1px solid var(--rv-border); box-shadow: var(--rv-shadow);
  display: flex; flex-direction: column; overflow: hidden; font: 14px/20px var(--rv-font); }
.panel * { font-family: var(--rv-font); }
.panel-head { display: flex; align-items: center; gap: 4px; padding: 6px 6px 0; }
.panel-head strong { flex: 1; padding: 8px 6px; font: 500 14px/20px var(--rv-font); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.icon { flex: none; width: 32px; height: 32px; border: 0; border-radius: 6px; padding: 8px; background: none; color: var(--rv-muted); cursor: pointer; }
.icon:hover, .back:hover { background: var(--rv-hover); }
.icon svg { width: 100%; height: 100%; display: block; }
.back { border: 0; background: none; color: var(--rv-text); cursor: pointer; padding: 8px 6px; border-radius: 6px; font: 500 14px/20px var(--rv-font); }
.panel-head .t-note { display: none; }
.panel-body { flex: 1; min-height: 0; display: flex; padding: 0 6px max(6px, env(safe-area-inset-bottom)); }
/* The panel fills the screen above (or below) the button: the list in a 300 px column, the note filling the rest. Each scrolls on its own. */
.split { flex: 1; min-height: 0; display: grid; grid-template-columns: 300px minmax(0, 1fr); gap: 12px; }
.side, .note { min-height: 0; overflow: auto; -webkit-overflow-scrolling: touch; }
.note { border: 1px solid var(--rv-border); border-radius: 8px; padding: 0 8px; }
.note .detail { padding: 12px 6px; }
.note .detail h3 { font-size: 16px; line-height: 24px; }
.note .detail img { max-height: 60vh; }
.note .empty, .note .loading { padding: 14px 6px; }
.row.on { background: var(--rv-hover); }
.panel:not(.reading) .back { display: none; }
@media (min-width: 720px) {
  .panel .back { display: none; }
}
/* Narrow: one at a time. The list, or the note with Back and its ID in the header. */
@media (max-width: 719px) {
  .split { grid-template-columns: minmax(0, 1fr); }
  .panel.reading .side, .panel:not(.reading) .note { display: none; }
  .panel.reading .t-app { display: none; }
  .panel.reading .t-note { display: block; }
  .note { border: 0; padding: 0; }
  .note .detail img { max-height: 40vh; }
}
/* The browser's own scrollbar, dark when the device is (color-scheme in the theme), like the app's. */
.tabs { display: flex; gap: 4px; padding: 6px 0; margin-bottom: 6px; border-bottom: 1px solid var(--rv-border); }
.tab { display: flex; align-items: baseline; gap: 6px; border: 0; border-radius: 6px; padding: 6px 10px; background: none;
  color: var(--rv-muted); cursor: pointer; font: 500 14px/20px var(--rv-font); }
.tab span { font: inherit; }
.tab .tab-count { color: var(--rv-faint); font-weight: 400; font-variant-numeric: tabular-nums; }
.tab:hover { color: var(--rv-text); }
.tab.on { background: var(--rv-hover); color: var(--rv-text); }
.empty, .loading, .failed { padding: 10px 6px 14px; color: var(--rv-muted); }
.failed { color: var(--rv-danger); }
/* A note is a menu row: its title and status on one line, then its id and what it's about. */
.row { display: grid; grid-template-columns: auto 1fr auto; grid-template-areas: "title title status" "id meta meta"; gap: 0 8px;
  width: 100%; text-align: left; border: 0; background: none; color: var(--rv-text); padding: 8px 6px; border-radius: 6px; cursor: pointer; }
.row:hover, .row:focus-visible { background: var(--rv-hover); outline: none; }
.row:disabled { cursor: default; color: var(--rv-faint); }
.row .id { grid-area: id; color: var(--rv-muted); font-size: 12px; line-height: 16px; }
.row .title { grid-area: title; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.row .chip { grid-area: status; background: none; color: var(--rv-muted); padding: 0; font: 14px/20px var(--rv-font); }
.row .meta { grid-area: meta; color: var(--rv-muted); font-size: 12px; line-height: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chip { display: inline-block; border-radius: 999px; padding: 1px 8px; font: 500 12px/18px var(--rv-font); background: var(--rv-soft); color: var(--rv-muted); white-space: nowrap; }
.chip.s-new { color: #2f6fdb; }
.chip.s-in-progress { color: #b26a00; }
.chip.s-ready-to-check { color: #1f8a3e; }
.chip.outdated { color: #b26a00; font-weight: 400; }
.detail { padding: 8px 6px 10px; display: grid; gap: 10px; }
.detail h3 { margin: 0; font: 500 14px/20px var(--rv-font); }
.detail .line { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; color: var(--rv-muted); font-size: 12px; }
.detail .text { white-space: pre-wrap; overflow-wrap: anywhere; }
.detail img { max-width: 100%; max-height: 40vh; border-radius: 8px; border: 1px solid var(--rv-border); display: block; cursor: zoom-in; }
.detail pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: 12px/1.4 ui-monospace, Menlo, Consolas, monospace;
  background: var(--rv-soft); border-radius: 8px; padding: 8px; }
.replies { display: grid; gap: 8px; }
.reply { background: var(--rv-soft); border-radius: 8px; padding: 8px 10px; }
.reply .by { color: var(--rv-muted); font-size: 12px; line-height: 16px; }
.reply .body { white-space: pre-wrap; overflow-wrap: anywhere; }
.added { margin-top: 8px; display: grid; gap: 6px; }
.added-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--rv-muted); font-size: 12px; line-height: 16px; }
.added-head span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.added img { max-height: 24vh; }
.added pre { margin: 0; }
button.link { background: none; border: 0; padding: 0; height: auto; color: var(--rv-text); font: inherit; font-size: 12px; font-weight: 500; cursor: pointer; text-decoration: underline; text-underline-offset: 2px; }
.detail .keys { color: var(--rv-muted); font-size: 12px; line-height: 16px; }
.detail textarea { min-height: 64px; }
.buttons { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.buttons button { border: 1px solid var(--rv-border); border-radius: 6px; height: 32px; padding: 0 12px; cursor: pointer;
  font: 500 14px/20px var(--rv-font); background: var(--rv-bg); color: var(--rv-text); }
.buttons button:hover:not(:disabled) { background: var(--rv-hover); }
.buttons button.primary, .buttons button.primary:hover:not(:disabled) { background: var(--rv-primary); color: var(--rv-on-primary); border-color: var(--rv-primary); }
.buttons button:disabled { opacity: .4; cursor: default; }
.detail .error { color: var(--rv-danger); font-size: 13px; }
.show-layer { position: absolute; left: 0; top: 0; width: 0; height: 0; }
.show-mark { position: absolute; border: 3px solid #7c3aed; border-radius: 10px; pointer-events: none;
  box-shadow: 0 0 0 4px rgba(124,58,237,.25); }
.show-card { position: fixed; bottom: 16px; width: 320px; max-width: calc(100vw - 32px); background: var(--rv-bg); color: var(--rv-text);
  border: 1px solid var(--rv-border); border-radius: 12px; box-shadow: var(--rv-shadow); padding: 12px; display: grid; gap: 8px;
  font: 14px/20px var(--rv-font); }
.show-card * { font-family: var(--rv-font); }
.show-card.left { left: 16px; }
.show-card.right { right: 16px; }
.show-card .title { font-weight: 500; overflow-wrap: anywhere; }
.show-card .sub { color: var(--rv-muted); font-size: 12px; }
.show-card img { max-width: 100%; max-height: 45vh; border-radius: 8px; border: 1px solid var(--rv-border); display: block; justify-self: start; cursor: zoom-in; }
@media (max-width: 640px) {
  .show-card { left: 0; right: 0; bottom: 0; width: auto; max-width: none; border-radius: 12px 12px 0 0;
    padding-bottom: max(12px, env(safe-area-inset-bottom)); }
  .show-card.left, .show-card.right { left: 0; right: 0; }
  .show-card img { max-height: 26vh; }
}
`;
