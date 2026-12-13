/** `reviewist dev -- <command>`: the gateway on the app's address, the dev server behind it. */
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import type { Database } from "../core/db/index.ts";
import { freePort, joinArgs, runDevServer, stopDevServer } from "../core/dev-server.ts";
import { devUpdater } from "../core/dev-update/index.ts";
import { type Gateway, type GatewayOptions, startGateway } from "../core/gateway/index.ts";
import { appNoteRoutes, type Inbox, lastNoteNumber, startInbox } from "../modules/inbox/index.ts";
import { bundleVersion, noteRoutes, overlayScript, type UpdateNotice } from "../modules/overlay/index.ts";
import { getSetting } from "../modules/settings/index.ts";
import { appFor, profileFor, recordPort } from "../modules/setup/index.ts";

const say = (text: string) => console.log(`\x1b[36m[reviewist]\x1b[0m ${text}`);

export async function dev(db: Database, args: string[], portOption: number | undefined): Promise<number> {
  const command = joinArgs(args);
  if (!command) throw new Error("Give the dev command after --, such as: reviewist dev -- next dev");
  const cwd = process.cwd();
  const app = appFor(db, cwd);
  if (!app) {
    say("This project isn't connected, so the dev server starts without Reviewist. Run: reviewist connect");
    return await new Promise((resolve) => {
      const child = runDevServer(command, {}, cwd);
      const stop = () => stopDevServer(child);
      process.once("SIGINT", stop);
      process.once("SIGTERM", stop);
      child.on("exit", (code) => resolve(code ?? 0));
    });
  }
  const profile = profileFor(db, app);
  const envPort = process.env.PORT ? Number(process.env.PORT) : undefined;
  const appPort = portOption ?? profile.portInCommand(command) ?? envPort ?? profile.defaultPort;
  if (!appPort) throw new Error("Reviewist can't tell which port the app uses. Add --port to the dev command, such as: reviewist dev --port 5173 -- vite");
  const host = profile.hostInCommand(command);

  const devPort = await freePort();
  // Notes go to the main checkout; code is looked up in the checkout that is running.
  const started: { gateway?: Gateway } = {};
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
  let sessionAfter = lastNoteNumber(app.projectDir);
  const appNotes = appNoteRoutes({ abbreviation: app.abbreviation, projectDir: app.projectDir }, { sessionAfter: () => sessionAfter });
  const routes: GatewayOptions["routes"] = async (req, res, path) => (await receive(req, res, path)) || appNotes(req, res, path);
  // Dev auto-update (decision 0006) keeps the Reviewist checkout this runs from up to date.
  const updater = devUpdater({ root: fileURLToPath(new URL("../..", import.meta.url)), log: say });
  const autoUpdate = () => getSetting(db, "dev.autoUpdate") === true;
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
      if (autoUpdate()) void updater.check();
    },
    status: (): { update?: UpdateNotice } => (autoUpdate() ? { update: { ...updater.status(), bundle: bundleVersion() } } : {}),
    routes,
  }).catch((err: NodeJS.ErrnoException) => {
    if (err.code === "EADDRINUSE") throw new Error(`Port ${appPort} is already in use. Is the app already running?`);
    throw err;
  });
  started.gateway = gateway;
  recordPort(db, app.id, gateway.port);
  const inbox = await openInbox(db);
  say(`${app.name} (${app.abbreviation}, ${profile.label}) on http://localhost:${appPort}. Notes go to ${app.projectDir}/reviewist`);
  if (autoUpdate()) say("Dev auto-update is on: page loads pull and build new commits on the Reviewist folder's branch.");

  const launch = profile.launchOn(command, devPort);
  return await new Promise<number>((resolve) => {
    let child = runDevServer(launch.command, launch.env, cwd);
    let stopping = false;
    const interactive = process.stdin.isTTY === true;
    const rl = interactive ? readline.createInterface({ input: process.stdin }) : undefined;

    const finish = async (code: number) => {
      rl?.close();
      await Promise.all([gateway.close(), inbox?.close()]);
      resolve(code);
    };
    const watch = () =>
      child.on("exit", (code, signal) => {
        if (stopping) return void finish(code ?? 0);
        if (!interactive) {
          say(`The dev server stopped (${signal ?? `exit code ${code}`}).`);
          return void finish(code ?? 1);
        }
        say(`The dev server stopped (${signal ?? `exit code ${code}`}). Pages show Reviewist's own page meanwhile.`);
        say("Press Enter to start it again, or Ctrl+C to quit.");
      });
    watch();

    rl?.on("line", () => {
      if (child.exitCode === null && child.signalCode === null) return;
      say("Starting the dev server again.");
      sessionAfter = lastNoteNumber(app.projectDir);
      child = runDevServer(launch.command, launch.env, cwd);
      watch();
    });
    const stop = () => {
      if (stopping) return;
      stopping = true;
      if (child.exitCode !== null || child.signalCode !== null) void finish(0);
      else stopDevServer(child);
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
}

/**
 * Starts the full inbox on its own port, unless another `reviewist dev` already has it. One
 * inbox covers every connected app.
 */
export async function openInbox(db: Database): Promise<Inbox | undefined> {
  const port = getSetting(db, "inbox.port") as number;
  try {
    const inbox = await startInbox({ db, port });
    say(`Inbox for every app, on this PC only: ${inbox.url}`);
    return inbox;
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EADDRINUSE") throw err;
    say(`Inbox: http://localhost:${port}/ (its port is already in use, likely by another reviewist dev)`);
    return undefined;
  }
}
