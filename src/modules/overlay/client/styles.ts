/** The overlay's styles, kept inside its shadow root so the app's styles and ours never mix. */
export const styles = `
:host { all: initial; }
* { box-sizing: border-box; font: 15px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; }
button { -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
.marks { position: absolute; left: 0; top: 0; width: 0; height: 0; }
.mark { position: absolute; border: 3px solid #e5484d; border-radius: 10px; pointer-events: none;
  box-shadow: 0 0 0 9999px rgba(0,0,0,0); transition: opacity .3s; }
.mark.drawing { border-style: dashed; }
.shield { position: fixed; inset: 0; background: rgba(20,20,40,.06); cursor: crosshair; touch-action: manipulation;
  -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent; }
.hint { position: fixed; left: 50%; top: max(12px, env(safe-area-inset-top)); transform: translateX(-50%);
  max-width: calc(100vw - 24px); background: #1d1d22; color: #fff; padding: 8px 14px; border-radius: 999px;
  box-shadow: 0 4px 16px rgba(0,0,0,.25); pointer-events: none; text-align: center; }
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
  -webkit-tap-highlight-color: transparent; touch-action: manipulation; }
.button:active { scale: .95; }
.button.following { transition: scale 150ms cubic-bezier(0.23,0.88,0.26,0.92), background 150ms ease; }
@media (prefers-reduced-motion: reduce) { .button { transition: background 150ms ease; } }
.button .glyph { flex: none; width: calc(100% - 4px); max-width: 32px; aspect-ratio: 1; margin: 0 2px; border-radius: 9999px;
  display: grid; place-items: center; transition: background 250ms cubic-bezier(0.23,0.88,0.26,0.92); }
.button:hover .glyph { background: hsla(0,0%,100%,.13); }
.button .glyph svg { width: 100%; height: 100%; display: block; }
.button.pill .glyph { width: auto; height: calc(100% - 4px); }
.button .label { display: flex; align-items: center; height: calc(100% - 4px); padding: 0 8px; margin-right: 2px; white-space: nowrap;
  font: 500 13px/1 __nextjs-Geist, Geist, -apple-system, "Source Sans Pro", system-ui, sans-serif; color: #fff;
  font-variant-numeric: tabular-nums; gap: 4px; }
.button .label .num { min-width: 3ch; text-align: right; }
.button.active { background: rgba(217,119,6,.95); }
.button:focus-visible { outline: 2px solid #8ab4ff; outline-offset: 3px; }
.dot { position: absolute; top: 2px; right: 0; width: 8px; height: 8px; border-radius: 50%; background: #fff;
  box-shadow: 0 0 0 1px #171717; pointer-events: none; }
.count { position: absolute; top: -4px; right: -4px; min-width: 18px; height: 18px; border-radius: 9px; padding: 0 5px;
  background: #e5484d; color: #fff; font-size: 11px; font-weight: 700; line-height: 18px; text-align: center; }
.stack { position: fixed; display: flex; flex-direction: column; align-items: flex-end; gap: 8px;
  max-width: min(320px, calc(100vw - 24px)); }
.stack.left { align-items: flex-start; }
.stack.down { flex-direction: column-reverse; }
.banner { background: #fff4e5; color: #5c3b00; border: 1px solid #f5c26b;
  padding: 8px 12px; border-radius: 10px; box-shadow: 0 4px 14px rgba(0,0,0,.15); font-size: 14px; }
.notice { display: flex; align-items: center; gap: 8px; background: #1d1d22; color: #fff; border-radius: 10px;
  box-shadow: 0 4px 14px rgba(0,0,0,.3); font-size: 14px; }
.notice.info { padding: 8px 6px 8px 12px; }
.notice span { font-size: 14px; }
.notice .reload { border: 0; background: none; color: inherit; padding: 10px 14px; cursor: pointer; font-weight: 600; font-size: 14px; }
.notice .close { flex: none; width: 28px; height: 28px; border: 0; border-radius: 6px; padding: 6px; background: none;
  color: inherit; cursor: pointer; }
.notice .close svg { width: 100%; height: 100%; display: block; }
.notes-button { height: 36px; border: 0; border-radius: 9999px; padding: 0 14px; cursor: pointer; color: #fff;
  font: 500 13px/1 __nextjs-Geist, Geist, -apple-system, "Source Sans Pro", system-ui, sans-serif;
  background: rgba(0,0,0,.8); -webkit-backdrop-filter: blur(48px); backdrop-filter: blur(48px);
  box-shadow: 0 0 0 1px #171717, inset 0 0 0 1px hsla(0,0%,100%,.14), 0 16px 32px -8px rgba(0,0,0,.24); }
.notes-button:hover { background: rgba(40,40,40,.85); }
.toast { position: fixed; left: 50%; bottom: max(80px, calc(env(safe-area-inset-bottom) + 70px)); transform: translateX(-50%);
  background: #1d1d22; color: #fff; padding: 10px 16px; border-radius: 10px; box-shadow: 0 4px 16px rgba(0,0,0,.3);
  max-width: calc(100vw - 24px); }
.sheet { position: fixed; right: 16px; bottom: 16px; width: 360px; max-width: calc(100vw - 32px); background: #fff; color: #1d1d22;
  border-radius: 12px; border: 1px solid rgba(0,0,0,.08); box-shadow: 0 1px 1px rgba(0,0,0,.02), 0 4px 8px -4px rgba(0,0,0,.04), 0 16px 24px -8px rgba(0,0,0,.06), 0 10px 30px rgba(0,0,0,.12);
  padding: 14px; display: grid; gap: 10px; overflow: auto; }
.sheet-head { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.sheet-head strong { font-weight: 650; }
.where { color: #666; font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
textarea { width: 100%; min-height: 84px; resize: vertical; border: 1px solid #ccc; border-radius: 10px; padding: 8px 10px;
  font-size: 16px; color: inherit; background: #fff; }
textarea:focus { outline: 2px solid #8ab4ff; border-color: transparent; }
.tags { display: flex; flex-wrap: wrap; gap: 6px; }
.tags button { border: 1px solid #ccc; background: #fff; color: #1d1d22; border-radius: 999px; padding: 5px 12px; cursor: pointer; }
.tags button[aria-pressed="true"] { background: #1d1d22; color: #fff; border-color: #1d1d22; }
.actions { display: flex; justify-content: flex-end; gap: 8px; align-items: center; }
.actions .error { color: #c62828; font-size: 13px; margin-right: auto; }
.actions button { border: 0; border-radius: 10px; padding: 9px 16px; cursor: pointer; font-weight: 600; }
.cancel { background: #eee; color: #1d1d22; }
.save { background: #1d1d22; color: #fff; }
.save:disabled { opacity: .4; cursor: default; }
.menu { position: fixed; min-width: 190px; background: #fff; color: #1d1d22; border-radius: 10px; padding: 4px;
  box-shadow: 0 8px 30px rgba(0,0,0,.25); border: 1px solid #ddd; display: grid; }
.menu button { border: 0; background: none; text-align: left; padding: 8px 12px; border-radius: 6px; cursor: pointer; color: inherit; }
.menu button:hover:not(:disabled), .menu button:focus-visible { background: #f0f0f3; outline: none; }
.menu button:disabled { color: #aaa; cursor: default; }
@media (prefers-color-scheme: dark) {
  .sheet, .menu { background: #232327; color: #eee; border-color: rgba(255,255,255,.1); }
  textarea { background: #1b1b1e; border-color: #444; }
  .tags button { background: #232327; color: #eee; border-color: #555; }
  .tags button[aria-pressed="true"] { background: #eee; color: #1d1d22; }
  .cancel { background: #3a3a40; color: #eee; }
  .save { background: #eee; color: #1d1d22; }
  .where { color: #aaa; }
  .menu button:hover:not(:disabled), .menu button:focus-visible { background: #34343a; }
}
`;

/** An R drawn like the Next.js mark's N: a 1.86 stroke, the same height, centred in 32 px. */
export const rIcon = `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.86" stroke-linejoin="round"
  aria-hidden="true"><path d="M12.6 21.8V10.2h4.2a3 3 0 0 1 0 6h-4.2"/><path d="M16.4 16.2l3.6 5.6"/></svg>`;
/** The check shown while marking, the same stroke as the R. */
export const checkIcon = `<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.86" stroke-linecap="round"
  stroke-linejoin="round" aria-hidden="true"><path d="M11 16.4l3.4 3.4 6.6-7.2"/></svg>`;
export const closeIcon = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"
  aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>`;
