/**
 * `reviewist dev -- <command>`: the app's dev server, with Reviewist's own server in front of it
 * on the app's address. This process keeps the dev server running; Reviewist's server runs in
 * a child process (`dev-worker.ts`), which restarts by itself after an update changes it, so the
 * app's dev server never has to (decision 0013). Keep this file small: a change to it, or to
 * `core/dev-server.ts`, still needs `reviewist dev` restarted by hand.
 */
import { type ChildProcess, fork } from "node:child_process";
import readline from "node:readline";
import { fileURLToPath } from "node:url";
import type { Database } from "../core/db/index.ts";
import { freePort, joinArgs, runDevServer, stopDevServer } from "../core/dev-server.ts";
import { supervisorStamp } from "../core/dev-update/index.ts";
import { appFor, profileFor } from "../modules/setup/index.ts";
import { reviewistRoot, say, type ServeOptions } from "./serve.ts";
import type { FromWorker, ToWorker } from "./dev-worker.ts";

/** The worker's entry: the .ts file when run from source, the built .js otherwise. */
const workerEntry = fileURLToPath(new URL(import.meta.url.endsWith(".ts") ? "./dev-worker.ts" : "./dev-worker.js", import.meta.url));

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
  const chosenPort = portOption ?? profile.portInCommand(command) ?? envPort;
  const appPort = chosenPort ?? profile.defaultPort;
  if (!appPort) throw new Error("Reviewist can't tell which port the app uses. Add --port to the dev command, such as: reviewist dev --port 5173 -- vite");
  const devPort = await freePort();
  const serveOptions: ServeOptions = { cwd, appPort, nextFreePort: chosenPort === undefined, host: profile.hostInCommand(command), devPort, supervisorStarted: supervisorStamp(reviewistRoot) };
  const launch = profile.launchOn(command, devPort);

  return await new Promise<number>((resolve) => {
    let stopping = false;
    let devServer: ChildProcess | undefined;
    let worker: ChildProcess | undefined;
    let restartWanted = false;
    let finished = false;
    const interactive = process.stdin.isTTY === true;
    const rl = interactive ? readline.createInterface({ input: process.stdin }) : undefined;
    const devRunning = () => devServer !== undefined && devServer.exitCode === null && devServer.signalCode === null;
    const send = (m: ToWorker) => {
      if (worker?.connected) worker.send(m);
    };

    const finish = (code: number) => {
      if (finished) return;
      finished = true;
      rl?.close();
      if (devRunning()) stopDevServer(devServer as ChildProcess);
      const done = () => resolve(code);
      if (worker && worker.exitCode === null && worker.signalCode === null) {
        worker.once("exit", done);
        send({ type: "stop" });
        // If it doesn't stop by itself, end it.
        setTimeout(() => worker?.kill(), 5000).unref();
      } else done();
    };

    /** Starts Reviewist's server; resolves once it listens, or with the reason it couldn't. */
    const startWorker = () =>
      new Promise<string | undefined>((ready) => {
        const w = fork(workerEntry, [], { cwd, env: { ...process.env, REVIEWIST_SERVE: JSON.stringify(serveOptions) }, stdio: "inherit" });
        worker = w;
        let up = false;
        w.on("message", (m: FromWorker) => {
          if (m.type === "ready") {
            up = true;
            // A restart after an update keeps the address the app got.
            serveOptions.appPort = m.port;
            ready(undefined);
          } else if (m.type === "failed") ready(m.message);
          else if (m.type === "sessionAfter") serveOptions.sessionAfter = m.value;
          else if (m.type === "restart") {
            restartWanted = true;
            say(`${m.why}: restarting Reviewist's server. The app's dev server keeps running.`);
          }
        });
        w.on("exit", (code) => {
          if (!up) return ready(`Reviewist's server stopped (exit code ${code}).`);
          if (stopping || finished) return;
          if (restartWanted) {
            restartWanted = false;
            void startWorker().then((problem) => {
              if (!problem) return say("Reviewist's server restarted.");
              say(`Reviewist's server couldn't start after the update: ${problem}`);
              say("Fix it, then run npm run dev again.");
              finish(1);
            });
            return;
          }
          say(`Reviewist's server stopped (exit code ${code}).`);
          finish(code || 1);
        });
      });

    const startDevServer = () => {
      const child = runDevServer(launch.command, launch.env, cwd);
      devServer = child;
      child.on("exit", (code, signal) => {
        if (stopping) return finish(code ?? 0);
        if (!interactive) {
          say(`The dev server stopped (${signal ?? `exit code ${code}`}).`);
          return finish(code ?? 1);
        }
        say(`The dev server stopped (${signal ?? `exit code ${code}`}). Pages show Reviewist's own page meanwhile.`);
        say("Press Enter to start it again, or Ctrl+C to quit.");
      });
    };

    void startWorker().then((problem) => {
      if (problem) {
        say(problem);
        return finish(1);
      }
      startDevServer();
    });

    rl?.on("line", () => {
      if (!devServer || devRunning()) return;
      say("Starting the dev server again.");
      send({ type: "devRestarted" });
      startDevServer();
    });
    const stop = () => {
      if (stopping) return;
      stopping = true;
      if (!devRunning()) finish(0);
      else stopDevServer(devServer as ChildProcess);
    };
    process.once("SIGINT", stop);
    process.once("SIGTERM", stop);
  });
}
