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
  | (Base & { type: "choice"; default: string; choices: readonly string[] })
  | (Base & { type: "text"; default: string; maxLength: number });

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
    key: "errors.offerSave",
    description: "Next.js: offer to save each new error as a bug, once per error",
    type: "boolean",
    default: true,
    perApp: true,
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
    key: "updates.check",
    description: "Check once a day for a new Reviewist release and show it in the notes panel",
    type: "boolean",
    default: true,
    perApp: false,
  },
  {
    key: "agents.maxRunning",
    description: "How many agent sessions may work at once; more wait as Queued. 0: no limit",
    type: "number",
    default: 5,
    min: 0,
    max: 100,
    perApp: false,
  },
  {
    key: "agents.default",
    description: "Name of the agent Send uses first. Empty: the first agent added",
    type: "text",
    default: "",
    maxLength: 60,
    perApp: true,
  },
  {
    key: "agents.permissionMode",
    description: "What a Claude Code session started by Send may do without asking: auto, acceptEdits (edits and note commands only) or bypassPermissions (everything)",
    type: "choice",
    default: "auto",
    choices: ["auto", "acceptEdits", "bypassPermissions"],
    perApp: true,
  },
  {
    key: "agents.waitForPlanOk",
    description: "A session started by Send posts what it found and its plan in the note, then waits for your OK before changing code",
    type: "boolean",
    default: true,
    perApp: true,
  },
  {
    key: "feedback.source",
    description: "Where the Live tab reads the live app's reports: its feedback route (https://…/api/feedback), or github:owner/repo when reports go to GitHub issues. Set it with: reviewist live set",
    type: "text",
    default: "",
    maxLength: 500,
    perApp: true,
  },
  {
    key: "panel.lastWindow",
    description: "The notes panel's window it opens on, dev or live: the one used last (decision 0036)",
    type: "choice",
    default: "dev",
    choices: ["dev", "live"],
    perApp: true,
  },
];

export function findDefinition(key: string): SettingDefinition | undefined {
  return definitions.find((d) => d.key === key);
}
