import { menuTheme } from "../../../core/client/theme.ts";

/** The overlay's styles, kept inside its shadow root so the app's styles and ours never mix. */
export const styles = `
:host { all: initial; }
${menuTheme}
* { box-sizing: border-box; font: 15px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; }
button { -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
.marks { position: absolute; left: 0; top: 0; width: 0; height: 0; }
.mark { position: absolute; border: 3px solid #e5484d; border-radius: 10px; pointer-events: none;
  box-shadow: 0 0 0 9999px rgba(0,0,0,0); transition: opacity .3s; }
.mark.drawing { border-style: dashed; }
.shield { position: fixed; inset: 0; background: rgba(20,20,40,.06); cursor: crosshair; touch-action: manipulation;
  -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
.hint { position: fixed; left: 50%; top: max(12px, env(safe-area-inset-top)); transform: translateX(-50%);
  max-width: calc(100vw - 24px); background: var(--rv-glass); color: #fff; padding: 9px 14px; border-radius: 9999px;
  -webkit-backdrop-filter: blur(48px); backdrop-filter: blur(48px); box-shadow: var(--rv-glass-ring);
  font: 500 13px/18px var(--rv-font); pointer-events: none; text-align: center; }
/* Styled as a sibling of the Next.js badge, measured from Next.js 16: the same size, glass
   background, rings, shadow and 13 px label. Its amber inner ring, and amber fill while marking,
   are the colours Next.js itself uses for its amber badge. */
.button { position: fixed; width: 36px; height: 36px; min-width: 36px; border-radius: 9999px; border: 0; padding: 0; cursor: pointer;
  background: rgba(0,0,0,.8); color: #fff; -webkit-backdrop-filter: blur(48px); backdrop-filter: blur(48px);
  box-shadow: 0 0 0 1px #171717, inset 0 0 0 1px rgba(245,158,11,.9), 0 16px 32px -8px rgba(0,0,0,.24);
  display: flex; align-items: center; user-select: none; -webkit-user-select: none;
  /* It trails the framework's badge slightly when that moves, as if following it. */
  transition: scale 150ms cubic-bezier(0.23,0.88,0.26,0.92), background 150ms ease,
    top 220ms cubic-bezier(0.23,0.88,0.26,0.92), right 220ms cubic-bezier(0.23,0.88,0.26,0.92),
    bottom 220ms cubic-bezier(0.23,0.88,0.26,0.92), left 220ms cubic-bezier(0.23,0.88,0.26,0.92);
  -webkit-tap-highlight-color: transparent; touch-action: none; }
.button:active { scale: .95; }
.button.following, .notes-pill.following { transition: scale 150ms cubic-bezier(0.23,0.88,0.26,0.92), background 150ms ease; }
@media (prefers-reduced-motion: reduce) { .button, .notes-pill { transition: background 150ms ease; } }
.button .glyph { flex: none; width: calc(100% - 4px); max-width: 32px; aspect-ratio: 1; margin: 0 2px; border-radius: 9999px;
  display: grid; place-items: center; transition: background 250ms cubic-bezier(0.23,0.88,0.26,0.92); }
.button:hover .glyph { background: hsla(0,0%,100%,.13); }
.button .glyph svg { width: 100%; height: 100%; display: block; }
.button.active { background: rgba(217,119,6,.95); }
/* In Live (decision 0036): a red inner ring, and red fill while marking. */
.button.live { box-shadow: 0 0 0 1px #171717, inset 0 0 0 1px rgba(239,68,68,.95), 0 16px 32px -8px rgba(0,0,0,.24); }
.button.live.active { background: rgba(220,38,38,.95); }
.button:focus-visible, .notes-pill:focus-visible { outline: 2px solid #8ab4ff; outline-offset: 3px; }
/* The grey Notes pill, the same glass as Next.js's own badge, out from under the button. */
.notes-pill { position: fixed; height: 36px; display: flex; align-items: center; gap: 4px; border: 0; border-radius: 9999px;
  padding: 0 calc(var(--under, 36px) + 6px) 0 12px; cursor: pointer; color: #fff; white-space: nowrap;
  font: 500 13px/1 var(--rv-font); font-variant-numeric: tabular-nums;
  background: var(--rv-glass); -webkit-backdrop-filter: blur(48px); backdrop-filter: blur(48px); box-shadow: var(--rv-glass-ring);
  user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; touch-action: manipulation;
  transition: background 150ms ease,
    top 220ms cubic-bezier(0.23,0.88,0.26,0.92), right 220ms cubic-bezier(0.23,0.88,0.26,0.92),
    bottom 220ms cubic-bezier(0.23,0.88,0.26,0.92), left 220ms cubic-bezier(0.23,0.88,0.26,0.92); }
.notes-pill.to-right { padding: 0 12px 0 calc(var(--under, 36px) + 6px); }
.notes-pill[hidden] { display: none; }
/* Measured from Next.js 16's badge with "1 Issue": 118.25 x 36, its own logo included. */
.notes-pill:not(.status) { box-sizing: border-box; width: 118.25px; gap: 6px; }
/* The count sits against the right padding; room for more digits is to its left. */
.notes-pill .n { display: inline-block; width: 3ch; margin-left: auto; text-align: right; color: hsla(0,0%,100%,.6); }
.notes-pill .n.changed { color: #8ab4ff; }
.notes-pill .n.needs { color: #fbbf24; }
.notes-pill.status { gap: 6px; }
.notes-pill .tone { width: 8px; height: 8px; border-radius: 50%; flex: none; }
.notes-pill .tone.done { background: #22c55e; }
.notes-pill .tone.warn { background: #f59e0b; }
.notes-pill:hover { background: rgba(31,31,31,.9); }
.dot { position: absolute; top: 2px; right: 0; width: 8px; height: 8px; border-radius: 50%; background: #fff;
  box-shadow: 0 0 0 1px #171717; pointer-events: none; }
.tally { position: absolute; top: -4px; right: -4px; min-width: 16px; height: 16px; border-radius: 8px; padding: 0 4px;
  background: #fff; color: #171717; box-shadow: 0 0 0 1px #171717; font: 600 10px/16px var(--rv-font);
  font-variant-numeric: tabular-nums; text-align: center; pointer-events: none; }
.tally.changed { background: #2f6fdb; color: #fff; }
/* Needs you (v1.1 step 4): an agent waits for an answer in a note. Wins over a change. */
.tally.needs { background: #f59e0b; color: #171717; }
.dot.needs { background: #f59e0b; }
.count { position: absolute; top: -4px; right: -4px; min-width: 18px; height: 18px; border-radius: 9px; padding: 0 5px;
  background: #e5484d; color: #fff; font-size: 11px; font-weight: 700; line-height: 18px; text-align: center; }
.stack { position: fixed; display: flex; flex-direction: column; align-items: flex-end; gap: 8px;
  max-width: min(320px, calc(100vw - 24px)); }
.stack.left { align-items: flex-start; }
.stack.down { flex-direction: column-reverse; }
/* Menus, the note sheet and notices: the Next.js dev tools menu (see core/client/theme.ts). */
.banner, .notice, .sheet, .menu { background: var(--rv-bg); color: var(--rv-text); border: 1px solid var(--rv-border);
  border-radius: 12px; box-shadow: var(--rv-shadow); font: 14px/20px var(--rv-font); }
.banner { padding: 8px 12px; }
.banner::before { content: ""; display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: #f59e0b; margin-right: 8px; }
.notice { display: flex; align-items: center; gap: 8px; }
.notice.info { padding: 6px 6px 6px 12px; }
.notice span { font: inherit; }
.notice .close { flex: none; width: 28px; height: 28px; border: 0; border-radius: 6px; padding: 6px; background: none;
  color: var(--rv-muted); cursor: pointer; }
.notice .close:hover { background: var(--rv-hover); }
.notice .close svg { width: 100%; height: 100%; display: block; }
.toast { position: fixed; left: 50%; bottom: max(80px, calc(env(safe-area-inset-bottom) + 70px)); transform: translateX(-50%);
  background: var(--rv-glass); color: #fff; padding: 9px 16px; border-radius: 9999px; font: 500 13px/18px var(--rv-font);
  -webkit-backdrop-filter: blur(48px); backdrop-filter: blur(48px); box-shadow: var(--rv-glass-ring); max-width: calc(100vw - 24px); }
.sheet { position: fixed; right: 16px; bottom: 16px; width: 320px; max-width: calc(100vw - 32px);
  padding: 0; display: grid; gap: 0; overflow: auto; }
.sheet > * { margin: 0 12px; }
.sheet-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin: 0 6px; padding: 14px 6px 8px; }
.sheet-head strong { font: 500 14px/20px var(--rv-font); }
.where { color: var(--rv-muted); font: 14px/20px var(--rv-font); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sheet textarea { width: calc(100% - 24px); margin-bottom: 8px; }
textarea { width: 100%; min-height: 88px; resize: vertical; border: 1px solid var(--rv-field); border-radius: 6px; padding: 8px 10px;
  font: 16px/22px var(--rv-font); color: var(--rv-text); background: var(--rv-bg); }
textarea::placeholder { color: var(--rv-faint); }
textarea:focus { outline: 2px solid #8ab4ff; border-color: transparent; }
.tags { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.tags button { border: 1px solid var(--rv-field); background: var(--rv-bg); color: var(--rv-text); border-radius: 999px; padding: 3px 10px;
  cursor: pointer; font: 500 13px/20px var(--rv-font); }
.tags button[aria-pressed="true"] { background: var(--rv-primary); color: var(--rv-on-primary); border-color: var(--rv-primary); }
.keys { color: var(--rv-muted); font: 12px/16px var(--rv-font); margin-bottom: 12px; }
.suggest { position: absolute; right: 12px; min-width: 160px; padding: 6px; display: grid; z-index: 1; background: var(--rv-bg);
  border: 1px solid var(--rv-border); border-radius: 12px; box-shadow: var(--rv-shadow); }
.suggest[hidden] { display: none; }
.suggest button { display: flex; justify-content: space-between; gap: 8px; border: 0; background: none; color: var(--rv-text);
  text-align: left; padding: 8px 6px; border-radius: 6px; cursor: pointer; font: 14px/20px var(--rv-font); }
.suggest button[aria-selected="true"], .suggest button:hover { background: var(--rv-hover); }
.suggest span { font: inherit; }
.suggest .slash { color: var(--rv-muted); }
.actions { display: flex; justify-content: flex-end; gap: 8px; align-items: center; margin: 0; padding: 6px;
  background: var(--rv-footer); border-top: 1px solid var(--rv-border); }
.actions .error { color: var(--rv-danger); font: 13px/18px var(--rv-font); margin-right: auto; padding-left: 6px; }
.actions button { border: 1px solid var(--rv-border); border-radius: 6px; height: 32px; padding: 0 12px; cursor: pointer;
  font: 500 14px/20px var(--rv-font); }
.cancel { background: var(--rv-bg); color: var(--rv-text); }
.cancel:hover { background: var(--rv-hover); }
.save { background: var(--rv-primary); color: var(--rv-on-primary); border-color: var(--rv-primary) !important; }
.save:disabled { opacity: .4; cursor: default; }
.offer { position: fixed; width: 320px; max-width: calc(100vw - 32px); padding: 12px 12px 12px; display: grid; gap: 6px;
  background: var(--rv-bg); color: var(--rv-text); border: 1px solid var(--rv-border); border-radius: 12px; box-shadow: var(--rv-shadow);
  font: 14px/20px var(--rv-font); }
.offer strong { font: 500 14px/20px var(--rv-font); }
.offer .what { overflow-wrap: anywhere; max-height: 60px; overflow: hidden; }
.offer .where { color: var(--rv-muted); font: 12px/16px var(--rv-font); overflow-wrap: anywhere; }
.offer .actions { background: none; border: 0; padding: 6px 0 0; }
.menu { position: fixed; min-width: 248px; padding: 6px; display: grid; }
.menu button { border: 0; background: none; text-align: left; padding: 8px 6px; border-radius: 6px; cursor: pointer; color: inherit;
  font: 14px/20px var(--rv-font); }
.menu button:hover:not(:disabled), .menu button:focus-visible { background: var(--rv-hover); outline: none; }
.menu button:disabled { color: var(--rv-faint); cursor: default; }
`;

/** An R drawn like the Next.js mark's N: a 1.86 stroke, the same height, centred in 32 px. */
export const rIcon = `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.86" stroke-linejoin="round"
  aria-hidden="true"><path d="M12.6 21.8V10.2h4.2a3 3 0 0 1 0 6h-4.2"/><path d="M16.4 16.2l3.6 5.6"/></svg>`;
/** The check shown while marking, the same stroke as the R. */
export const checkIcon = `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.86" stroke-linecap="round"
  stroke-linejoin="round" aria-hidden="true"><path d="M11 16.4l3.4 3.4 6.6-7.2"/></svg>`;
export const closeIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"
  aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
