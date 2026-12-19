/**
 * Reviewist's own server for one app: the gateway on the app's address and the routes for notes,
 * the notes panel's included. `reviewist dev` runs it in a child process (see `dev-worker.ts`), so that it
 * can restart after an update while the app's dev server keeps running (decision 0013).
 */
import { fileURLToPath } from "node:url";
import type { Database } from "../core/db/index.ts";
import { devUpdater } from "../core/dev-update/index.ts";
import { type GatewayOptions, startGateway } from "../core/gateway/index.ts";
import { followQueue, writeProjectReadme } from "../modules/agents/index.ts";
import { agentWorkflowPath, writeAgentWorkflow } from "../modules/github-issues/index.ts";
import { appNoteRoutes, lastNoteNumber } from "../modules/inbox/index.ts";
import { bundleVersion, noteRoutes, overlayScript, type UpdateNotice } from "../modules/overlay/index.ts";
import { getSetting } from "../modules/settings/index.ts";
import { appFor, profileFor, recordPort, refreshFrameworks } from "../modules/setup/index.ts";
import { releaseUpdates } from "../modules/updates/index.ts";

export const say = (text: string) => console.log(`\x1b[36m[reviewist]\x1b[0m ${text}`);

/** What `reviewist dev` hands its server when it starts it. */
export type ServeOptions = {
  /** The folder `reviewist dev` runs in. */
  cwd: string;
  /** The app's own address, which the gateway takes over. */
  appPort: number;
  /**
   * Nobody chose the port (it's the framework's default): if it's taken, use the next free one,
   * as Next.js does on its own (decision 0032). A port the developer chose stays an error.
   */
  nextFreePort?: boolean;
  host?: string;
  /** Where the app's dev server listens. */
  devPort: number;
  /** The last note number when the dev server started; the button counts notes after it. */
  sessionAfter?: number;
  /** The supervisor's files when `reviewist dev` started, so a change to them is noticed. */
  supervisorStarted?: string;
};

export type Serving = {
  /** Where the gateway listens: `appPort`, or the next free port after it. */
  port: number;
  /** The dev server started again: count notes from now. Returns the new starting number. */
  devRestarted(): number;
  sessionAfter(): number;
  close(): Promise<void>;
};

/** The Reviewist package folder this runs from. */
export const reviewistRoot = fileURLToPath(new URL("../..", import.meta.url));

/**
 * Starts the gateway. `restart` is called when Reviewist's own server code
 * changed on disk, after a dev update or an installed release; the caller then closes this and
 * starts it again.
 */
export async function serve(db: Database, options: ServeOptions, restart: (why: string) => void): Promise<Serving> {
  const { cwd, appPort, host, devPort } = options;
  // A release may have added support for a framework that an app was connected with.
  for (const changed of refreshFrameworks(db)) say(`${changed.name} now uses the ${changed.label} profile.`);
  const app = appFor(db, cwd);
  if (!app) throw new Error("This project isn't connected any more. Run: reviewist connect");
  // Keeps reviewist/README.md in step with this version's guide, after an update too.
  writeProjectReadme(app.projectDir);
  // And the GitHub agent workflow, where the developer set it up and hasn't edited it (decision 0025).
  if (writeAgentWorkflow(app.projectDir, { onlyIfPresent: true }) === "written")
    say(`Updated ${agentWorkflowPath} for this version of Reviewist. Commit and push it to keep the agent workflow current.`);
  const profile = profileFor(db, app);

  const started: { gateway?: Awaited<ReturnType<typeof startGateway>> } = {};
  // Notes go to the main checkout; code is looked up in the checkout that is running.
  const locate = {
    projectDir: cwd,
    fetchDev: (p: string) => (started.gateway ? started.gateway.fetchDev(p) : Promise.reject(new Error("The gateway isn't running."))),
  };
  const receive = noteRoutes({ notesProjectDir: app.projectDir, abbreviation: app.abbreviation, locate });
  // The app's pages see and change this app's open notes only (the plan's access limits).
  // The button counts notes made since the dev server last started, so a restart resets it.
  let sessionAfter = options.sessionAfter ?? lastNoteNumber(app.projectDir);
  const appNotes = appNoteRoutes(
    { abbreviation: app.abbreviation, projectDir: app.projectDir },
    // The panel shows a release on offer; installing it is a command on the PC (decision 0018).
    // A note marked in the Live window is located in the same checkout, then sent to the live app (decision 0036).
    { sessionAfter: () => sessionAfter, db, updates: () => releases.api.state(), locate },
  );
  const routes: GatewayOptions["routes"] = async (req, res, path) => (await receive(req, res, path)) || appNotes(req, res, path);

  // Dev auto-update (decision 0006) keeps the Reviewist checkout this runs from up to date.
  const updater = devUpdater({ root: reviewistRoot, log: say, supervisorStarted: options.supervisorStarted });
  const autoUpdate = () => getSetting(db, "dev.autoUpdate") === true;
  // Releases (decision 0013): a daily check, and noticing a release installed by another process.
  const releases = releaseUpdates({ db, root: reviewistRoot, log: say, supervisorStarted: options.supervisorStarted, restart });
  let restarting = false;
  const restartOnce = (why: string) => {
    if (restarting) return;
    restarting = true;
    restart(why);
  };

  const start = (port: number) => startGateway({
    listen: { port, host },
    target: { port: devPort },
    devRequestPaths: profile.devRequestPaths,
    // Settings are read on each page load, so a change shows on the next reload.
    overlayScript: () =>
      overlayScript({
        app: app.abbreviation,
        appName: app.name,
        profile: profile.id,
        holdTime: getSetting(db, "marking.holdTime") as number,
        longPress: getSetting(db, "marking.longPress") as boolean,
        offerErrors: getSetting(db, "errors.offerSave", app.id) as boolean,
        devUpdate: autoUpdate(),
      }),
    onPageLoad: () => {
      if (autoUpdate()) {
        void updater.check().then(() => {
          if (updater.serverChanged()) restartOnce("Reviewist's server changed in the update");
        });
      } else releases.onPageLoad();
    },
    status: (): { update?: UpdateNotice } => {
      if (autoUpdate()) return { update: { ...updater.status(), bundle: bundleVersion() } };
      const restartByHand = releases.restartByHand();
      return restartByHand ? { update: { state: "idle", restart: true, bundle: bundleVersion() } } : {};
    },
    routes,
  });
  const gateway = await listenFrom(appPort, options.nextFreePort === true, start);
  if (gateway.port !== appPort) say(`Port ${appPort} is in use, so the app is on port ${gateway.port} instead.`);
  started.gateway = gateway;
  recordPort(db, app.id, gateway.port);
  releases.start();
  // Queued agent sessions (agents.maxRunning) start as others finish, even with no panel open.
  const queue = setInterval(() => void followQueue(db).catch(() => {}), 10_000);
  queue.unref();
  say(`${app.name} (${app.abbreviation}, ${profile.label}) on http://localhost:${gateway.port}. Notes go to ${app.projectDir}/reviewist`);
  if (autoUpdate()) say("Dev auto-update is on: page loads pull and build new commits on the Reviewist folder's branch.");

  return {
    port: gateway.port,
    devRestarted() {
      sessionAfter = lastNoteNumber(app.projectDir);
      return sessionAfter;
    },
    sessionAfter: () => sessionAfter,
    async close() {
      releases.stop();
      clearInterval(queue);
      await gateway.close();
    },
  };
}

/** How many ports after a taken default port are tried before giving up. */
const portsToTry = 20;

/**
 * Starts listening on `port`. If it's taken and `tryNext` is set, tries the ports after it, one
 * at a time, as Next.js does with its default port.
 */
export async function listenFrom<T>(port: number, tryNext: boolean, start: (port: number) => Promise<T>): Promise<T> {
  const last = Math.min(tryNext ? port + portsToTry : port, 65535);
  for (let p = port; ; p++) {
    try {
      return await start(p);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "EADDRINUSE") throw err;
      if (p < last) continue;
      if (!tryNext) throw new Error(`Port ${port} is already in use. Is the app already running? Stop it, or choose another port.`, { cause: err });
      throw new Error(`Ports ${port} to ${p} are all in use. Stop something using them, or choose a port with --port.`, { cause: err });
    }
  }
}
