/**
 * Reviewist's own server for one app: the gateway on the app's address, the inbox, and the
 * routes for notes. `reviewist dev` runs it in a child process (see `dev-worker.ts`), so that it
 * can restart after an update while the app's dev server keeps running (decision 0013).
 */
import { fileURLToPath } from "node:url";
import type { Database } from "../core/db/index.ts";
import { devUpdater } from "../core/dev-update/index.ts";
import { type GatewayOptions, startGateway } from "../core/gateway/index.ts";
import { appNoteRoutes, type Inbox, lastNoteNumber, startInbox } from "../modules/inbox/index.ts";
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
  host?: string;
  /** Where the app's dev server listens. */
  devPort: number;
  /** The last note number when the dev server started; the button counts notes after it. */
  sessionAfter?: number;
  /** The supervisor's files when `reviewist dev` started, so a change to them is noticed. */
  supervisorStarted?: string;
};

export type Serving = {
  /** The dev server started again: count notes from now. Returns the new starting number. */
  devRestarted(): number;
  sessionAfter(): number;
  close(): Promise<void>;
};

/** The Reviewist package folder this runs from. */
export const reviewistRoot = fileURLToPath(new URL("../..", import.meta.url));

/**
 * Starts the gateway and the inbox. `restart` is called when Reviewist's own server code
 * changed on disk, after a dev update or an installed release; the caller then closes this and
 * starts it again.
 */
export async function serve(db: Database, options: ServeOptions, restart: (why: string) => void): Promise<Serving> {
  const { cwd, appPort, host, devPort } = options;
  // A release may have added support for a framework that an app was connected with.
  for (const changed of refreshFrameworks(db)) say(`${changed.name} now uses the ${changed.label} profile.`);
  const app = appFor(db, cwd);
  if (!app) throw new Error("This project isn't connected any more. Run: reviewist connect");
  const profile = profileFor(db, app);

  const started: { gateway?: Awaited<ReturnType<typeof startGateway>> } = {};
  // Notes go to the main checkout; code is looked up in the checkout that is running.
  const receive = noteRoutes({
    notesProjectDir: app.projectDir,
    abbreviation: app.abbreviation,
    locate: {
      projectDir: cwd,
      fetchDev: (p) => (started.gateway ? started.gateway.fetchDev(p) : Promise.reject(new Error("The gateway isn't running."))),
    },
  });
  // The app's pages see and change this app's open notes only (the plan's access limits).
  // The button counts notes made since the dev server last started, so a restart resets it.
  let sessionAfter = options.sessionAfter ?? lastNoteNumber(app.projectDir);
  const appNotes = appNoteRoutes({ abbreviation: app.abbreviation, projectDir: app.projectDir }, { sessionAfter: () => sessionAfter, db });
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

  const gateway = await startGateway({
    listen: { port: appPort, host },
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
  }).catch((err: NodeJS.ErrnoException) => {
    if (err.code === "EADDRINUSE") throw new Error(`Port ${appPort} is already in use. Is the app already running?`);
    throw err;
  });
  started.gateway = gateway;
  recordPort(db, app.id, gateway.port);
  const inbox = await openInbox(db, releases);
  say(`${app.name} (${app.abbreviation}, ${profile.label}) on http://localhost:${appPort}. Notes go to ${app.projectDir}/reviewist`);
  if (autoUpdate()) say("Dev auto-update is on: page loads pull and build new commits on the Reviewist folder's branch.");

  return {
    devRestarted() {
      sessionAfter = lastNoteNumber(app.projectDir);
      return sessionAfter;
    },
    sessionAfter: () => sessionAfter,
    async close() {
      releases.stop();
      await Promise.all([gateway.close(), inbox?.close()]);
    },
  };
}

/**
 * Starts the full inbox on its own port, unless another `reviewist dev` already has it. One
 * inbox covers every connected app, and shows the update notice.
 */
export async function openInbox(db: Database, releases = releaseUpdates({ db, root: reviewistRoot, log: say })): Promise<Inbox | undefined> {
  const port = getSetting(db, "inbox.port") as number;
  try {
    const inbox = await startInbox({ db, port, updates: releases.api });
    say(`Inbox for every app, on this PC only: ${inbox.url}`);
    releases.start();
    return inbox;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EADDRINUSE") throw err;
    say(`Inbox: http://localhost:${port}/ (its port is already in use, likely by another reviewist dev)`);
    return undefined;
  }
}
