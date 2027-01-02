/**
 * The template's styles, inside its own shadow roots so the app's CSS and the template's never
 * meet. Colors, font and radius come from the theme's `--rvf-*` properties (theme.ts). Matches
 * the Figma page "Feedback template (v1.1)". Every tap target is at least 44 px.
 */
export const templateStyles = `
.root { height: 100%; font: 14px/20px var(--rvf-font); color: var(--rvf-text); -webkit-font-smoothing: antialiased; -webkit-text-size-adjust: 100%; }
.root, :where(.root) *, :where(.root) *::before, :where(.root) *::after { box-sizing: border-box; }
:where(.root) button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; text-align: inherit; -webkit-tap-highlight-color: transparent; }
:where(.root) button:disabled { cursor: default; }
:where(.root) :focus-visible { outline: 2px solid var(--rvf-accent); outline-offset: 2px; }
:where(.root) svg { flex: none; display: block; }
[hidden] { display: none !important; }

.report-button { position: fixed; z-index: 2147483647; bottom: calc(var(--rvf-bottom) + env(safe-area-inset-bottom, 0px)); right: calc(var(--rvf-side) + env(safe-area-inset-right, 0px));
  height: 44px; padding: 0 18px 0 16px; border-radius: 22px; display: inline-flex; align-items: center; gap: 8px; font-weight: 500;
  background: var(--rvf-primary); color: var(--rvf-on-primary); box-shadow: 0 8px 24px -6px rgba(0,0,0,.24); }
.left .report-button { right: auto; left: calc(var(--rvf-side) + env(safe-area-inset-left, 0px)); }
.report-button:active { opacity: .85; }

.scrim { position: fixed; inset: 0; z-index: 2147483647; background: var(--rvf-scrim); touch-action: none; }
/* One fixed size, set by the Report tab, whichever tab is open; content scrolls inside. */
.sheet { position: fixed; z-index: 2147483647; left: 0; right: 0; bottom: 0; height: calc(441px + env(safe-area-inset-bottom, 0px)); max-height: 85vh; max-height: 85dvh; display: flex; flex-direction: column; overflow: hidden;
  background: var(--rvf-bg); color: var(--rvf-text); border: 1px solid var(--rvf-border); border-radius: 16px 16px 0 0; padding-bottom: env(safe-area-inset-bottom, 0px);
  box-shadow: 0 1px 1px rgba(0,0,0,.02), 0 4px 8px -4px rgba(0,0,0,.04), 0 16px 24px -8px rgba(0,0,0,.06); }
.grabber { display: flex; justify-content: center; padding: 8px 0 2px; flex: none; }
.grabber span { width: 36px; height: 4px; border-radius: 2px; background: var(--rvf-muted); opacity: .4; }
@media (min-width: 640px) {
  .scrim, .grabber { display: none; }
  .sheet { left: auto; right: calc(var(--rvf-side) + env(safe-area-inset-right, 0px)); bottom: calc(var(--rvf-bottom) + 52px + env(safe-area-inset-bottom, 0px)); width: 380px; height: 427px;
    max-height: min(640px, calc(100vh - var(--rvf-bottom) - 76px)); border-radius: var(--rvf-radius); padding-bottom: 0; }
  .left .sheet { right: auto; left: calc(var(--rvf-side) + env(safe-area-inset-left, 0px)); }
}
.head { display: flex; align-items: center; padding: 0 4px 0 8px; border-bottom: 1px solid var(--rvf-border); flex: none; }
.tabs { display: flex; flex: 1; min-width: 0; }
.tab { height: 48px; padding: 0 10px; display: inline-flex; align-items: center; gap: 6px; font-weight: 500; color: var(--rvf-muted); box-shadow: inset 0 -2px 0 transparent; }
.tab[aria-selected="true"] { color: var(--rvf-text); box-shadow: inset 0 -2px 0 var(--rvf-text); }
.tab .n { font-size: 12px; font-weight: 400; color: var(--rvf-faint); }
.icon-btn { width: 44px; height: 44px; display: inline-flex; align-items: center; justify-content: center; color: var(--rvf-muted); border-radius: 8px; flex: none; }
.icon-btn:hover { background: var(--rvf-hover); }
.scroll { overflow: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch; flex: 1 1 auto; min-height: 0; }

.form { display: flex; flex-direction: column; gap: 12px; padding: 16px; }
.seg { display: flex; gap: 2px; padding: 3px; border-radius: 10px; background: var(--rvf-soft); }
.seg button { flex: 1; height: 38px; border-radius: 8px; font-weight: 500; text-align: center; color: var(--rvf-muted); }
.seg button[aria-pressed="true"] { background: var(--rvf-raised); color: var(--rvf-text); box-shadow: 0 1px 2px rgba(0,0,0,.08); }
.field { font: inherit; color: var(--rvf-text); background: var(--rvf-bg); border: 1px solid var(--rvf-field); border-radius: 8px; padding: 11px 12px; width: 100%; margin: 0; display: block; }
.field::placeholder { color: var(--rvf-faint); opacity: 1; }
textarea.field { min-height: 120px; resize: vertical; }
@media (pointer: coarse) { .field { font-size: 16px; line-height: 20px; } }
.btn { height: 44px; padding: 0 16px; border-radius: 8px; display: inline-flex; align-items: center; justify-content: center; gap: 8px; font-weight: 500; text-align: center; white-space: nowrap; flex: none; }
.btn.primary { background: var(--rvf-primary); color: var(--rvf-on-primary); }
.btn.primary:disabled { opacity: .4; }
.btn.secondary { background: var(--rvf-bg); border: 1px solid var(--rvf-field); }
.btn.secondary:hover, .btn.ghost:hover { background: var(--rvf-hover); }
.wide { width: 100%; }
.tint { position: relative; }
.tint::before { content: ""; position: absolute; inset: 0; border-radius: inherit; background: currentColor; opacity: .12; pointer-events: none; }
.marked { display: flex; align-items: center; gap: 8px; height: 44px; padding: 0 4px 0 12px; border-radius: 8px; color: var(--rvf-accent); font-weight: 500; }
.marked .what { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.marked .btn, .marked .icon-btn { color: var(--rvf-text); }
.switch-row { display: flex; align-items: center; gap: 12px; }
.switch-row .label { flex: 1; min-width: 0; }
.small { font-size: 12px; line-height: 17px; color: var(--rvf-muted); }
.switch { width: 44px; height: 44px; display: inline-flex; align-items: center; justify-content: center; flex: none; }
.track { width: 40px; height: 24px; border-radius: 12px; background: var(--rvf-hover); position: relative; transition: background .15s; }
.knob { position: absolute; top: 2px; left: 2px; width: 20px; height: 20px; border-radius: 50%; background: var(--rvf-bg); transition: transform .15s; box-shadow: 0 1px 2px rgba(0,0,0,.2); }
.switch[aria-checked="true"] .track { background: var(--rvf-primary); }
.switch[aria-checked="true"] .knob { transform: translateX(16px); background: var(--rvf-on-primary); }
.error { color: var(--rvf-danger); font-size: 13px; line-height: 18px; margin: 0; }

.sent { display: flex; flex-direction: column; align-items: center; gap: 8px; padding: 28px 16px 16px; text-align: center; }
.tick { width: 40px; height: 40px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: var(--rvf-success); }
.tick::before { opacity: .14; }
.sent h2 { font-size: 16px; line-height: 23px; font-weight: 600; margin: 0; }
.sent p { margin: 0; color: var(--rvf-muted); }
.actions { display: flex; gap: 8px; width: 100%; padding-top: 12px; }
.actions .btn { flex: 1; }

.list { display: flex; flex-direction: column; gap: 2px; padding: 6px; }
.row { display: flex; flex-direction: column; gap: 4px; padding: 10px 12px; border-radius: 8px; width: 100%; min-height: 44px; }
.row:hover, .row[aria-current="true"] { background: var(--rvf-hover); }
.row .top { display: flex; gap: 8px; align-items: flex-start; }
.row .title { flex: 1; min-width: 0; font-weight: 500; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.chip { flex: none; border-radius: 999px; padding: 1px 8px; font-size: 12px; line-height: 17px; font-weight: 500; background: var(--rvf-soft); color: var(--rvf-muted); white-space: nowrap; }
.chip.s-new { color: #2f6fdb; }
.chip.s-progress { color: #b26a00; }
.chip.s-done { color: #1f8a3e; }
.empty, .failed { padding: 24px 16px; text-align: center; color: var(--rvf-muted); margin: 0; }
.scroll.center { display: flex; flex-direction: column; justify-content: center; }
.failed { color: var(--rvf-danger); }

.report { display: flex; flex-direction: column; gap: 12px; padding: 4px 16px 16px; }
.back { height: 44px; display: inline-flex; align-items: center; gap: 4px; color: var(--rvf-muted); font-weight: 500; align-self: flex-start; }
.line { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.text { font-size: 15px; line-height: 21px; white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; }
.shot { display: block; border: 1px solid var(--rvf-border); border-radius: 8px; overflow: hidden; background: var(--rvf-soft); align-self: flex-start; min-width: 44px; min-height: 44px; }
.shot img { display: block; max-width: 120px; max-height: 80px; }
.shot.big img { max-width: min(320px, 100%); max-height: 240px; }
.replies { display: flex; flex-direction: column; gap: 10px; }
.reply { padding: 8px 12px; border-radius: 10px; background: var(--rvf-soft); }
.reply.own { background: var(--rvf-hover); }
.who { display: flex; gap: 6px; align-items: center; font-size: 12px; line-height: 17px; flex-wrap: wrap; }
.who b { font-weight: 500; }
.who time { color: var(--rvf-faint); }
.reply p { margin: 2px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.tag { padding: 0 6px; border-radius: 999px; font-size: 11px; line-height: 16px; font-weight: 500; color: var(--rvf-warn); }
.tag::before { opacity: .14; }
.tag.ai { color: var(--rvf-accent); }
.reply-box { flex: none; display: flex; flex-direction: column; gap: 8px; padding: 12px 16px; border-top: 1px solid var(--rvf-border); background: var(--rvf-bg); }
.reply-box .send { display: flex; gap: 8px; align-items: flex-end; }
.reply-box textarea.field { min-height: 44px; height: 44px; resize: none; flex: 1; }

.pointing { position: fixed; z-index: 2147483647; top: calc(16px + env(safe-area-inset-top, 0px)); left: 50%; transform: translateX(-50%); width: min(560px, calc(100vw - 32px));
  min-height: 44px; display: flex; align-items: center; gap: 8px; padding: 0 4px 0 16px; border-radius: 22px; background: rgba(0,0,0,.8); color: #fff;
  font-weight: 500; font-size: 13px; line-height: 18px; box-shadow: 0 0 0 1px rgba(255,255,255,.14), 0 16px 32px -8px rgba(0,0,0,.24); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); }
.pointing .say { flex: 1; padding: 4px 0; }
.pointing button { height: 44px; padding: 4px 0; color: #fff; }
.pointing button span { display: block; height: 36px; line-height: 36px; padding: 0 12px; border-radius: 18px; background: rgba(255,255,255,.16); }
.lightbox { position: fixed; inset: 0; z-index: 2147483647; background: rgba(0,0,0,.8); display: flex; align-items: center; justify-content: center; padding: 56px 16px 16px; }
.lightbox img { max-width: 100%; max-height: 100%; border-radius: 8px; }
.lightbox .icon-btn { position: absolute; top: calc(8px + env(safe-area-inset-top, 0px)); right: 8px; color: #fff; }

.review { height: 100%; min-height: 480px; display: flex; background: var(--rvf-bg); border: 1px solid var(--rvf-border); border-radius: var(--rvf-radius); overflow: hidden; }
.review .side { width: 360px; flex: none; border-right: 1px solid var(--rvf-border); display: flex; flex-direction: column; min-height: 0; }
.review .main { flex: 1; min-width: 0; display: flex; flex-direction: column; min-height: 0; }
.review.narrow .side { width: 100%; border-right: 0; }
.inline { height: 100%; min-height: 360px; display: flex; flex-direction: column; background: var(--rvf-bg); border: 1px solid var(--rvf-border); border-radius: var(--rvf-radius); overflow: hidden; }
.rhead { display: flex; flex-direction: column; gap: 10px; padding: 12px 12px 8px; flex: none; }
.rhead h2 { display: flex; gap: 8px; align-items: baseline; margin: 0; font-size: 18px; line-height: 26px; font-weight: 600; }
.rhead h2 span { font-size: 13px; font-weight: 400; color: var(--rvf-muted); }
.claude-bar { display: flex; align-items: center; gap: 8px; min-height: 44px; padding-left: 12px; border-radius: 8px; background: var(--rvf-soft); color: var(--rvf-muted); font-size: 13px; line-height: 19px; }
.claude-bar span { flex: 1; min-width: 0; }
.claude-bar button { height: 44px; padding: 0 12px; border-radius: 8px; font-weight: 500; color: var(--rvf-text); }
.claude-bar button:hover { background: var(--rvf-hover); }
.claude-bar button:disabled { opacity: .4; }
.search { position: relative; }
.search svg { position: absolute; left: 12px; top: 14px; color: var(--rvf-faint); pointer-events: none; }
.search .field { padding-left: 36px; height: 44px; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.fchip { position: relative; height: 32px; display: inline-flex; align-items: center; gap: 5px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--rvf-border); font-size: 13px; font-weight: 500; }
.fchip::after { content: ""; position: absolute; inset: -6px 0; }
.fchip .n { font-weight: 400; color: var(--rvf-faint); }
.fchip[aria-pressed="true"] { background: var(--rvf-primary); color: var(--rvf-on-primary); border-color: var(--rvf-primary); }
.fchip[aria-pressed="true"] .n { color: inherit; opacity: .7; }
.detail { padding: 20px; display: flex; flex-direction: column; gap: 14px; }
.review.narrow .detail { padding-top: 4px; }
.who-line { display: flex; gap: 12px; align-items: center; }
.who-line .name { flex: 1; min-width: 0; }
.who-line .name b { display: block; font-weight: 600; overflow-wrap: anywhere; }
select.field { height: 44px; width: auto; padding: 0 32px 0 12px; font-weight: 500; -webkit-appearance: none; appearance: none; flex: none;
  background: var(--rvf-bg) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' fill='none'%3E%3Cpath d='M4 6l4 4 4-4' stroke='%238f8f8f' stroke-width='1.5' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E") no-repeat right 10px center; }
.facts { display: grid; grid-template-columns: 96px 1fr; gap: 4px 12px; font-size: 13px; line-height: 19px; margin: 0; }
.facts dt { color: var(--rvf-muted); }
.facts dd { margin: 0; overflow-wrap: anywhere; }
.errors { background: var(--rvf-soft); border-radius: 8px; padding: 10px 12px; }
.errors h3 { font-size: 12px; line-height: 17px; font-weight: 500; color: var(--rvf-muted); margin: 0 0 4px; }
.errors pre { margin: 0; font: 12px/18px "Geist Mono", ui-monospace, Menlo, Consolas, monospace; color: var(--rvf-muted); white-space: pre-wrap; overflow-wrap: anywhere; }
`;
