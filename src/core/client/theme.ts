/**
 * The look of Reviewist's menus and popovers in the page, measured from the Next.js 16 dev
 * tools menu so they sit beside it as siblings: light, or dark when the device is, as Next.js's
 * are. Custom properties on the shadow root's host, for every module's styles there.
 */
export const menuTheme = `
:host {
  --rv-font: __nextjs-Geist, Geist, -apple-system, "Segoe UI", "Source Sans Pro", system-ui, sans-serif;
  --rv-bg: #fff; --rv-text: #171717; --rv-muted: #666; --rv-faint: #8f8f8f;
  --rv-border: rgba(0,0,0,.08); --rv-field: rgba(0,0,0,.12); --rv-hover: #ebebeb; --rv-footer: #fafafa; --rv-soft: #f5f5f5;
  --rv-mine: #e8f0fd; --rv-amber-text: #b26a00;
  --rv-primary: #171717; --rv-on-primary: #fff; --rv-danger: #c62828;
  --rv-shadow: 0 1px 1px rgba(0,0,0,.02), 0 4px 8px -4px rgba(0,0,0,.04), 0 16px 24px -8px rgba(0,0,0,.06);
  color-scheme: light;
  --rv-glass: rgba(0,0,0,.8);
  --rv-glass-ring: 0 0 0 1px #171717, inset 0 0 0 1px hsla(0,0%,100%,.14), 0 16px 32px -8px rgba(0,0,0,.24);
}
@media (prefers-color-scheme: dark) {
  :host {
    --rv-bg: #0a0a0a; --rv-text: #ededed; --rv-muted: #a0a0a0; --rv-faint: #8f8f8f;
    --rv-border: rgba(255,255,255,.145); --rv-field: rgba(255,255,255,.145); --rv-hover: #1f1f1f; --rv-footer: #000; --rv-soft: #1a1a1a;
    --rv-mine: #16243d; --rv-amber-text: #fbbf24;
    --rv-primary: #ededed; --rv-on-primary: #0a0a0a; --rv-danger: #ff6166;
    color-scheme: dark;
  }
}
`;
