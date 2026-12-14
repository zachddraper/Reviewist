/**
 * Framework profiles: what notes capture for each framework, and how its dev server is
 * started on another port. Everything specific to one framework stays in its profile.
 */

export type ProfileId = "nextjs" | "react" | "other";

export type DevServerLaunch = {
  command: string;
  env: Record<string, string>;
};

export type Profile = {
  id: ProfileId;
  label: string;
  /** What a note includes with this profile. */
  captures: readonly string[];
  /** What a note misses with this profile, for a support request. */
  missing?: readonly string[];
  /**
   * Paths of the framework's own dev requests that must carry the dev server's address as
   * their Origin, or phones get a page that loads but doesn't respond.
   */
  devRequestPaths: readonly string[];
  /** The port the app uses when its command doesn't say. */
  defaultPort?: number;
  /** The port the original command asks for, if it says. */
  portInCommand(command: string): number | undefined;
  /** The host the original command listens on, if it says. */
  hostInCommand(command: string): string | undefined;
  /** The command and environment that start the dev server on `port`, on this PC only. */
  launchOn(command: string, port: number): DevServerLaunch;
};

const portFlag = /(^|\s)(?:-p|--port)(?:\s+|=)(\d{1,5})(?=\s|$)/;
const hostFlag = /(^|\s)(?:-H|--hostname|--host)(?:\s+|=)\S+(?=\s|$)/g;

function portIn(command: string): number | undefined {
  const m = portFlag.exec(command);
  return m ? Number(m[2]) : undefined;
}

function hostIn(command: string): string | undefined {
  return /(?:^|\s)(?:-H|--hostname|--host)(?:\s+|=)(\S+)(?=\s|$)/.exec(command)?.[1];
}

function withoutFlags(command: string): string {
  return command.replace(new RegExp(portFlag.source, "g"), "$1").replace(hostFlag, "$1").replace(/\s+/g, " ").trim();
}

const generic = {
  devRequestPaths: [],
  portInCommand: portIn,
  hostInCommand: hostIn,
  launchOn(command: string, port: number): DevServerLaunch {
    // A port flag in the command is moved; otherwise PORT is the common convention.
    const moved = portIn(command) === undefined ? command : command.replace(portFlag, `$1--port ${port}`);
    return { command: moved, env: { PORT: String(port), HOST: "127.0.0.1" } };
  },
} satisfies Partial<Profile>;

export const profiles: Record<ProfileId, Profile> = {
  nextjs: {
    id: "nextjs",
    label: "Next.js",
    captures: [
      "Screenshot, page and device",
      "App version and commit",
      "Component, file and line, and about 20 lines of source",
      "The marked item's HTML",
      "Next.js errors, offered as bugs",
    ],
    devRequestPaths: ["/_next", "/__nextjs"],
    defaultPort: 3000,
    portInCommand: portIn,
    hostInCommand: hostIn,
    launchOn(command, port) {
      return { command: `${withoutFlags(command)} --port ${port} --hostname 127.0.0.1`, env: { PORT: String(port) } };
    },
  },
  react: {
    id: "react",
    label: "React",
    captures: [
      "Screenshot, page and device",
      "App version and commit",
      "Component, file and line where available, and the source around it",
      "The marked item's HTML",
    ],
    ...generic,
  },
  other: {
    id: "other",
    label: "Anything else",
    captures: ["Screenshot, page and device", "The marked item's HTML and position in the page", "Commit, if the project uses git"],
    missing: ["The component, file and line of the marked item", "The source around it", "The app's version", "The framework's own errors"],
    ...generic,
  },
};
