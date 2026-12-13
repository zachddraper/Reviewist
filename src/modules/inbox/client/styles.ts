/** Styles for the notes list and Show me, inside the overlay's shadow root. */
export const notesStyles = `
.panel { position: fixed; top: 16px; right: 16px; bottom: 16px; width: 380px; max-width: calc(100vw - 16px);
  background: #fff; color: #1d1d22; border-radius: 12px; border: 1px solid rgba(0,0,0,.08); box-shadow: 0 1px 1px rgba(0,0,0,.02), 0 4px 8px -4px rgba(0,0,0,.04), 0 16px 24px -8px rgba(0,0,0,.06), 0 10px 30px rgba(0,0,0,.12);
  display: flex; flex-direction: column; overflow: hidden; }
.panel-head { display: flex; align-items: center; gap: 8px; padding: 12px 10px 10px 14px; border-bottom: 1px solid #e6e6e6; }
.panel-head strong { flex: 1; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.icon { flex: none; width: 32px; height: 32px; border: 0; border-radius: 8px; padding: 7px; background: none; color: inherit; cursor: pointer; }
.icon svg { width: 100%; height: 100%; display: block; }
.back { border: 0; background: none; color: inherit; cursor: pointer; padding: 4px 6px; border-radius: 6px; font-weight: 600; }
.panel-body { flex: 1; overflow: auto; -webkit-overflow-scrolling: touch; padding: 6px 0 max(10px, env(safe-area-inset-bottom)); }
.tabs { display: flex; gap: 2px; margin: 4px 14px 8px; padding: 2px; border-radius: 9px; background: #f0f0f3; }
.tab { flex: 1; display: flex; justify-content: center; align-items: baseline; gap: 6px; border: 0; border-radius: 7px;
  padding: 6px 12px; background: none; color: #666; cursor: pointer; font-size: 13px; font-weight: 500; }
.tab span { font: inherit; }
.tab .tab-count { color: #888; font-size: 12px; font-variant-numeric: tabular-nums; }
.tab.on { background: #fff; color: #1d1d22; font-weight: 600; box-shadow: 0 1px 2px rgba(0,0,0,.1); }
.empty, .loading, .failed { padding: 18px 14px; color: #666; }
.failed { color: #c62828; }
.row { display: grid; grid-template-columns: 1fr auto; gap: 2px 8px; width: 100%; text-align: left; border: 0; background: none;
  color: inherit; padding: 10px 14px; cursor: pointer; border-bottom: 1px solid #f0f0f0; }
.row:hover, .row:focus-visible { background: #f5f5f7; outline: none; }
.row .id { color: #666; font-size: 12px; }
.row .title { grid-column: 1 / -1; font-weight: 550; }
.row .meta { grid-column: 1 / -1; color: #666; font-size: 12px; }
.chip { display: inline-block; border-radius: 999px; padding: 1px 8px; font-size: 12px; font-weight: 600; background: #eee; color: #333; white-space: nowrap; }
.chip.s-new { background: #e8f0fe; color: #1a4fb4; }
.chip.s-in-progress { background: #fff4e5; color: #8a5300; }
.chip.s-ready-to-check { background: #e6f6ea; color: #1d6b34; }
.chip.s-won-t-do { background: #eee; color: #666; }
.chip.outdated { background: #fff4e5; color: #8a5300; font-weight: 500; }
.detail { padding: 10px 14px; display: grid; gap: 10px; }
.detail h3 { margin: 0; font-size: 16px; font-weight: 650; }
.detail .line { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; color: #666; font-size: 12px; }
.detail .text { white-space: pre-wrap; overflow-wrap: anywhere; }
.detail img { max-width: 100%; max-height: 40vh; border-radius: 8px; border: 1px solid #e6e6e6; display: block; cursor: zoom-in; }
.detail pre { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: 12px/1.4 ui-monospace, Menlo, Consolas, monospace;
  background: #f5f5f7; border-radius: 8px; padding: 8px; }
.replies { display: grid; gap: 8px; }
.reply { border-left: 3px solid #ddd; padding: 2px 0 2px 10px; }
.reply .by { color: #666; font-size: 12px; }
.reply .body { white-space: pre-wrap; overflow-wrap: anywhere; }
.detail textarea { min-height: 64px; }
.buttons { display: flex; flex-wrap: wrap; gap: 8px; }
.buttons button { border: 0; border-radius: 10px; padding: 9px 14px; cursor: pointer; font-weight: 600; background: #eee; color: #1d1d22; }
.buttons button.primary { background: #1d1d22; color: #fff; }
.buttons button:disabled { opacity: .4; cursor: default; }
.detail .error { color: #c62828; font-size: 13px; }
.show-layer { position: absolute; left: 0; top: 0; width: 0; height: 0; }
.show-mark { position: absolute; border: 3px solid #7c3aed; border-radius: 10px; pointer-events: none;
  box-shadow: 0 0 0 4px rgba(124,58,237,.25); }
.show-card { position: fixed; bottom: 16px; width: 340px; max-width: calc(100vw - 32px); background: #fff; color: #1d1d22;
  border-radius: 14px; box-shadow: 0 10px 40px rgba(0,0,0,.3); padding: 12px; display: grid; gap: 8px; }
.show-card.left { left: 16px; }
.show-card.right { right: 16px; }
.show-card .title { font-weight: 650; overflow-wrap: anywhere; }
.show-card .sub { color: #666; font-size: 12px; }
.show-card img { max-width: 100%; max-height: 45vh; border-radius: 8px; border: 1px solid #e6e6e6; display: block; justify-self: start; cursor: zoom-in; }
@media (max-width: 640px) {
  .show-card { left: 0; right: 0; bottom: 0; width: auto; max-width: none; border-radius: 14px 14px 0 0;
    padding-bottom: max(12px, env(safe-area-inset-bottom)); }
  .show-card.left, .show-card.right { left: 0; right: 0; }
  .show-card img { max-height: 26vh; }
}
@media (prefers-color-scheme: dark) {
  .panel, .show-card { background: #232327; color: #eee; }
  .panel { border-color: rgba(255,255,255,.1); }
  .panel-head { border-color: #3a3a40; }
  .tabs { background: #1b1b1e; }
  .tab { color: #aaa; }
  .tab.on { background: #3a3a40; color: #eee; }
  .row { border-color: #2e2e33; }
  .row:hover, .row:focus-visible { background: #2c2c31; }
  .row .id, .row .meta, .detail .line, .reply .by, .empty, .loading, .show-card .sub { color: #aaa; }
  .detail pre { background: #1b1b1e; }
  .buttons button { background: #3a3a40; color: #eee; }
  .buttons button.primary { background: #eee; color: #1d1d22; }
  .detail img, .show-card img { border-color: #3a3a40; }
}
`;
