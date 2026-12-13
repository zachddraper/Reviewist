/** Every setting Reviewist has, with its default. Other modules read settings by key. */

type Base = {
  key: string;
  description: string;
  /** Can be set for one connected app, on top of the value for the whole PC. */
  perApp: boolean;
  /** Starts on, and only the owner can turn it off. */
  safeguard?: boolean;
};

export type SettingDefinition =
  | (Base & { type: "boolean"; default: boolean })
  | (Base & { type: "number"; default: number; min: number; max: number })
  | (Base & { type: "choice"; default: string; choices: readonly string[] });

export type SettingValue = boolean | number | string;

export const definitions: readonly SettingDefinition[] = [
  {
    key: "marking.holdTime",
    description: "Seconds to hold on a phone before dragging draws a box",
    type: "number",
    default: 0.4,
    min: 0.1,
    max: 3,
    perApp: false,
  },
  {
    key: "marking.longPress",
    description: "Long-press (phone) or right-click (desktop) opens Reviewist without the button",
    type: "boolean",
    default: true,
    perApp: false,
  },
  {
    key: "setup.profile",
    description: "Framework profile: what notes capture. auto uses the one setup detected",
    type: "choice",
    default: "auto",
    choices: ["auto", "nextjs", "react", "other"],
    perApp: true,
  },
  {
    key: "notes.trackInGit",
    description: "Track the app's reviewist/ folder in git",
    type: "boolean",
    default: false,
    perApp: true,
  },
  {
    key: "dev.autoUpdate",
    description: "For working on Reviewist itself: on each page load, pull and build new commits on the Reviewist folder's branch",
    type: "boolean",
    default: false,
    perApp: false,
  },
  {
    key: "inbox.port",
    description: "Port of the full inbox. It answers only on this PC; don't share this port",
    type: "number",
    default: 4747,
    min: 1024,
    max: 65535,
    perApp: false,
  },
];

export function findDefinition(key: string): SettingDefinition | undefined {
  return definitions.find((d) => d.key === key);
}
