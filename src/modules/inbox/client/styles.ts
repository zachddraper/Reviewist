import { menuTheme } from "../../../core/client/theme.ts";

/** Styles for the notes list and Show me, inside the overlay's shadow root: the Next.js dev tools menu's look (core/client/theme.ts). */
export const notesStyles = `
${menuTheme}
.panel { position: fixed; container: notes / inline-size;
  background: var(--rv-bg); color: var(--rv-text); border-radius: 12px; border: 1px solid var(--rv-border); box-shadow: var(--rv-shadow);
  display: flex; flex-direction: column; overflow: hidden; font: 14px/20px var(--rv-font); }
.panel * { font-family: var(--rv-font); }
.panel-head { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); align-items: center; gap: 8px; padding: 16px 16px 0; margin-bottom: 8px; }
.head-left { display: flex; align-items: center; gap: 4px; min-width: 0; }
.head-right { display: flex; justify-content: flex-end; }
.panel-head strong { flex: 0 1 auto; padding: 8px 6px; font: 500 14px/20px var(--rv-font); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.icon { flex: none; width: 32px; height: 32px; border: 0; border-radius: 6px; padding: 8px; background: none; color: var(--rv-muted); cursor: pointer; }
.icon:hover, .back:hover { background: var(--rv-hover); }
.icon svg { width: 100%; height: 100%; display: block; }
.back { border: 0; background: none; color: var(--rv-text); cursor: pointer; padding: 8px 6px; border-radius: 6px; font: 500 14px/20px var(--rv-font); }
.panel-head .t-note { display: none; }
/* Dev and Live (decision 0036): the window tabs, and in Live a red LIVE label and a red edge. */
.panel { --rv-live: #dc2626; }
@media (prefers-color-scheme: dark) { .panel { --rv-live: #ef4444; } }
/* Drawn over the panel, 4 px in from its edge, so it frames the window without moving anything. */
.panel.live::after { content: ""; position: absolute; inset: 4px; border: 1.5px solid var(--rv-live); border-radius: 9px; pointer-events: none; z-index: 5; }
/* Dev and Live in the middle of the header, the one shown underlined (red in Live). */
.win-tabs { position: relative; display: inline-flex; gap: 14px; }
.win { display: inline-flex; align-items: center; gap: 6px; border: 0; border-bottom: 2px solid transparent; border-radius: 0; padding: 5px 2px 3px; background: none;
  color: var(--rv-muted); cursor: pointer; font: 500 13px/17px var(--rv-font); }
.win:hover { color: var(--rv-text); }
.win.on { color: var(--rv-text); border-bottom-color: var(--rv-text); }
.panel.live .win.on { border-bottom-color: var(--rv-live); }
@media (pointer: coarse) { .win { padding: 9px 4px 7px; } }
/* A small red dot that looks lit from above: a highlight, the red, then a darker rim. */
/* Outside the tabs, so Dev and Live stay centred. */
.live-dot { position: absolute; left: calc(100% + 6px); top: calc(50% - 6px); width: 10px; height: 10px; border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, #ff9e9e 0, var(--rv-live) 45%, #991010 100%);
  box-shadow: 0 1px 2px rgba(153, 16, 16, .45), inset 0 -1px 1px rgba(0, 0, 0, .2); }
.live-unset { padding: 4px 0; }
.live-unset p { margin: 0 0 4px; }
.live-unset .command { display: inline-block; padding: 6px 8px; border-radius: 6px; background: var(--rv-hover); font: 13px/17px var(--rv-font); user-select: all; -webkit-user-select: all; }
.panel-body { flex: 1; min-height: 0; display: flex; padding: 0 16px max(16px, env(safe-area-inset-bottom)); }
/* The list in a 300 px column, the note filling the rest, when the panel is wide enough. Each scrolls on its own. */
.split { flex: 1; min-height: 0; display: grid; grid-template-columns: 300px minmax(0, 1fr); gap: 12px; }
.side, .note { min-height: 0; overflow: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; }
.panel textarea, .panel-body { overscroll-behavior: contain; }
.note { border: 1px solid var(--rv-border); border-radius: 8px; padding: 0 8px; }
.note .detail { padding: 12px 6px; }
.note .detail h3 { font-size: 16px; line-height: 24px; }
.note .detail img { max-height: 60vh; }
.note .empty, .note .loading { padding: 14px 6px; }
.row.on { background: var(--rv-hover); }
.panel-head:not(.reading) .back { display: none; }
@container notes (min-width: 720px) {
  .back { display: none; }
}
/* A narrow panel shows one at a time: the list, or the note with Back and its ID in the header. */
@container notes (max-width: 719px) {
  .split { grid-template-columns: minmax(0, 1fr); }
  .reading .side, .split:not(.reading) .note { display: none; }
  .reading .t-app { display: none; }
  .reading .t-note { display: block; }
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
/* Four tabs (with Live) scroll sideways in the 300 px column rather than wrap. */
.tabs { overflow-x: auto; scrollbar-width: none; }
.tabs::-webkit-scrollbar { display: none; }
.tab { flex: none; }
/* The Live tab (v1.1 step 5): where it reads, who sees a reply. */
.live-source { display: flex; gap: 8px; align-items: baseline; padding: 0 6px 8px; color: var(--rv-muted); font-size: 12px; line-height: 16px; }
.live-source span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chip.internal { color: var(--rv-amber-text); }
.who-sees { display: inline-flex; justify-self: start; gap: 2px; padding: 2px; border: 1px solid var(--rv-border); border-radius: 8px; }
.who-sees .seg { border: 0; border-radius: 6px; padding: 5px 10px; min-height: 28px; background: none; color: var(--rv-muted); cursor: pointer; font: 500 13px/18px var(--rv-font); }
.who-sees .seg.on { background: var(--rv-hover); color: var(--rv-text); }
@media (pointer: coarse) { .who-sees .seg { min-height: 40px; } }
/* Search, status chips and choosing several notes (decision 0018). */
.side { display: flex; flex-direction: column; }
.side > [hidden] { display: none; }
.search { height: 32px; border: 1px solid var(--rv-border); border-radius: 6px; padding: 0 10px; margin: 0 0 8px; background: var(--rv-bg); color: var(--rv-text); font: 14px/20px var(--rv-font); }
.filter-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.filter-chip { display: inline-flex; gap: 5px; align-items: baseline; border: 1px solid var(--rv-border); border-radius: 999px; padding: 3px 9px; background: none;
  color: var(--rv-text); cursor: pointer; font: 500 12px/16px var(--rv-font); }
.filter-chip .n { color: var(--rv-faint); font-weight: 400; font-variant-numeric: tabular-nums; }
.filter-chip:hover { background: var(--rv-hover); }
.filter-chip.on { background: var(--rv-primary); color: var(--rv-on-primary); border-color: var(--rv-primary); }
.filter-chip.on .n { color: inherit; opacity: .7; }
.choose { display: flex; flex-direction: column; gap: 6px; padding: 0 6px 6px; }
.select-line { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 20px; }
.select-line .chosen-count { color: var(--rv-muted); font-size: 13px; }
.select-links { display: flex; gap: 12px; }
.select-links button.link { font-size: 13px; }
.choose .buttons button { height: 28px; font-size: 13px; padding: 0 10px; }
.selecting { position: relative; user-select: none; -webkit-user-select: none; }
.row.selected, .row.selected:hover { background: none; box-shadow: inset 0 0 0 1px #2f6fdb; }
.select-box { position: absolute; z-index: 2; pointer-events: none; border: 1px solid #2f6fdb; background: rgba(47, 111, 219, .12); border-radius: 2px; }
.side > .error { color: var(--rv-danger); font-size: 13px; padding: 0 6px; }
.side > .error:empty { display: none; }
.session-row { padding: 8px 6px; border-radius: 6px; display: grid; gap: 4px; }
.session-row .top { display: flex; gap: 8px; align-items: baseline; }
.session-row .who { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.session-row .sub { color: var(--rv-muted); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; }
.session-row .buttons button.link { border: 0; background: none; height: auto; padding: 0; font-size: 12px; }
.session-row .buttons button:not(.link) { height: 28px; font-size: 13px; padding: 0 10px; }
.update-notice { display: flex; align-items: center; gap: 8px; margin: 6px 6px 0; padding: 6px 6px 6px 12px; border-radius: 8px;
  background: color-mix(in srgb, #2f6fdb 18%, var(--rv-bg)); font-size: 13px; line-height: 18px; }
.update-notice[hidden] { display: none; }
.update-notice .text { flex: 1; min-width: 0; }
.update-notice a.link { color: var(--rv-text); font-weight: 500; white-space: nowrap; }
.update-notice .icon { width: 28px; height: 28px; padding: 7px; }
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
.chat-title { color: var(--rv-muted); font: 500 12px/16px var(--rv-font); }
.reply { background: var(--rv-soft); border-radius: 8px; padding: 8px 10px; }
.reply .by { color: var(--rv-muted); font-size: 12px; line-height: 16px; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.reply .by .name { color: var(--rv-text); font-weight: 500; }
.reply .by .chip { background: var(--rv-bg); padding: 0 6px; font-weight: 500; }
/* Chat in the note (v1.1 step 4): your replies tinted blue; an agent's question outlined in amber. */
.reply.mine { background: var(--rv-mine); }
.reply.asks { box-shadow: inset 0 0 0 1px rgba(245,158,11,.9); }
.reply .waits, .progress { display: flex; align-items: center; gap: 6px; font-size: 12px; line-height: 16px; }
.reply .waits { margin-top: 4px; color: var(--rv-amber-text); font-weight: 500; }
.progress { color: var(--rv-muted); overflow-wrap: anywhere; }
.progress:empty { display: none; }
.amber-dot { width: 8px; height: 8px; border-radius: 50%; background: #f59e0b; flex: none; }
.progress .amber-dot { animation: rv-pulse 1.2s ease-in-out infinite; }
@keyframes rv-pulse { 50% { opacity: .35; } }
@media (prefers-reduced-motion: reduce) { .progress .amber-dot { animation: none; } }
.chip.s-needs-you { color: var(--rv-amber-text); background: rgba(245,158,11,.16); }
.row .chip.s-needs-you { background: none; }
.reply .body { white-space: pre-wrap; overflow-wrap: anywhere; }
.added { margin-top: 8px; display: grid; gap: 6px; }
.added-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; color: var(--rv-muted); font-size: 12px; line-height: 16px; }
.added-head span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.added img { max-height: 24vh; }
.added pre { margin: 0; }
.shots { margin-top: 8px; display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; }
.shots figure { margin: 0; display: grid; gap: 4px; min-width: 0; }
.shots figcaption { color: var(--rv-muted); font-size: 12px; line-height: 16px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.detail .shots img { width: 100%; max-height: 24vh; object-fit: contain; cursor: zoom-in; }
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
.detail .error:empty { display: none; }
/* The full inbox's actions in the panel (decision 0017). */
.buttons.start { justify-content: flex-start; align-items: center; }
.detail select { height: 32px; border: 1px solid var(--rv-border); border-radius: 6px; padding: 0 8px; background: var(--rv-bg); color: var(--rv-text); font: 500 14px/20px var(--rv-font); }
.tools { display: grid; gap: 10px; }
.tools > :empty { display: none; }
.tool-hint { color: var(--rv-muted); font-size: 12px; line-height: 16px; }
.sessions { display: grid; gap: 6px; }
.sessions:empty { display: none; }
.session { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 10px; font-size: 12px; line-height: 16px; color: var(--rv-muted); }
.session .who { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.run-state { font-weight: 500; }
.r-working { color: #2f6fdb; }
.r-waiting { color: #b26a00; }
.r-asking { color: #b26a00; }
.r-queued { color: var(--rv-muted); }
.r-finished { color: #1f8a3e; }
.r-failed { color: var(--rv-danger); }
.issue a.link { color: var(--rv-text); font-size: 13px; }
.issue-form { display: grid; gap: 8px; }
.issue-form input { height: 32px; border: 1px solid var(--rv-border); border-radius: 6px; padding: 0 8px; background: var(--rv-bg); color: var(--rv-text); font: 14px/20px var(--rv-font); }
.issue-form textarea.issue-body { min-height: 160px; font: 12px/1.5 ui-monospace, Menlo, Consolas, monospace; }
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
