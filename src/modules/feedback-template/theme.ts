/**
 * The template's look as CSS custom properties (`--rvf-*`) on its shadow root's host, light and
 * dark, measured from Reviewist's own notes panel (the Figma page "Feedback template (v1.1)").
 * The developer changes it through the provider's `theme` option. No DOM, no Node.
 */

export type ThemeColors = {
  bg: string;
  text: string;
  muted: string;
  faint: string;
  soft: string;
  hover: string;
  /** The chosen part of a segmented control. */
  raised: string;
  border: string;
  field: string;
  primary: string;
  onPrimary: string;
  /** Marks, links and the New status. */
  accent: string;
  danger: string;
  success: string;
  warn: string;
  scrim: string;
};

export type Theme = {
  /** Follow the device (default), or always light or dark. */
  mode?: "auto" | "light" | "dark";
  /** Shorthand for `accent` in both modes. */
  accent?: string;
  /** Corner radius of the sheet and popover, in px. Default 12. */
  radius?: number;
  /** Font stack. Default: Geist, then the system's. */
  font?: string;
  light?: Partial<ThemeColors>;
  dark?: Partial<ThemeColors>;
};

export const lightColors: ThemeColors = {
  bg: "#fff", text: "#171717", muted: "#666", faint: "#8f8f8f", soft: "#f5f5f5", hover: "#ebebeb", raised: "#fff",
  border: "rgba(0,0,0,.08)", field: "rgba(0,0,0,.12)", primary: "#171717", onPrimary: "#fff",
  accent: "#2f6fdb", danger: "#c62828", success: "#1f8a3e", warn: "#b26a00", scrim: "rgba(0,0,0,.32)",
};

export const darkColors: ThemeColors = {
  bg: "#0a0a0a", text: "#ededed", muted: "#a0a0a0", faint: "#8f8f8f", soft: "#1a1a1a", hover: "#1f1f1f", raised: "#1f1f1f",
  border: "rgba(255,255,255,.145)", field: "rgba(255,255,255,.145)", primary: "#ededed", onPrimary: "#0a0a0a",
  accent: "#5b8def", danger: "#ff6166", success: "#3fb867", warn: "#e0a040", scrim: "rgba(0,0,0,.5)",
};

export const defaultFont = 'Geist, -apple-system, "Segoe UI", Roboto, system-ui, sans-serif';

/** A value the developer gave, kept only if it can't end the declaration or the rule. */
export function cssValue(value: string | number | undefined): string | undefined {
  if (value === undefined) return undefined;
  const v = String(value).trim();
  if (!v || v.length > 200 || /[;{}<>\\]|\/\*/.test(v)) return undefined;
  return v;
}

const kebab = (k: string) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);

function declarations(base: ThemeColors, theme: Theme, own: Partial<ThemeColors> | undefined): string {
  const colors: ThemeColors = { ...base };
  const accent = cssValue(theme.accent);
  if (accent) colors.accent = accent;
  for (const [k, v] of Object.entries(own ?? {})) {
    const safe = cssValue(v);
    if (safe && k in colors) colors[k as keyof ThemeColors] = safe;
  }
  return Object.entries(colors).map(([k, v]) => `--rvf-${kebab(k)}: ${v};`).join(" ");
}

/** The `:host` rules for a theme: light, dark, or light with dark when the device is. */
export function themeCss(theme: Theme = {}): string {
  const radius = typeof theme.radius === "number" && Number.isFinite(theme.radius) ? Math.max(0, Math.min(40, theme.radius)) : 12;
  const common = `--rvf-font: ${cssValue(theme.font) ?? defaultFont}; --rvf-radius: ${radius}px;`;
  const light = `:host { ${common} ${declarations(lightColors, theme, theme.light)} color-scheme: light; }`;
  const dark = `:host { ${common} ${declarations(darkColors, theme, theme.dark)} color-scheme: dark; }`;
  if (theme.mode === "light") return light;
  if (theme.mode === "dark") return dark;
  return `${light}\n@media (prefers-color-scheme: dark) { ${dark} }`;
}
