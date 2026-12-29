/**
 * Public API of the feedback template module for code outside the page: its theme, the Report
 * button's placement and its text helpers, none of which use the DOM. The React template itself
 * is the browser entry `client.tsx`, published as `reviewist/feedback/react` (v1.1 step 3).
 */
export { cssValue, darkColors, defaultFont, lightColors, themeCss } from "./theme.ts";
export type { Theme, ThemeColors } from "./theme.ts";
export { buttonHeight, edge, spotFor } from "./placement.ts";
export type { Offset, Rect, Spot } from "./placement.ts";
export { firstLine, plural, safePicture, when } from "./format.ts";
