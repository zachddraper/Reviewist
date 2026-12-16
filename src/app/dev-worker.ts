/**
 * Entry point of Reviewist's own server under `reviewist dev` (see `dev.ts`). It runs the
 * gateway, and exits to be started again when an update changed its code.
 */
import { openDatabase } from "../core/db/index.ts";
import { say, serve, type ServeOptions } from "./serve.ts";

export type ToWorker = { type: "stop" } | { type: "devRestarted" };
export type FromWorker =
  | { type: "ready"; port: number }
  | { type: "failed"; message: string }
  | { type: "sessionAfter"; value: number }
  | { type: "restart"; why: string };

/** Sends a message to `reviewist dev`; resolves once it's on its way. */
const tell = (m: FromWorker) =>
  new Promise<void>((resolve) => {
    if (!process.connected || !process.send) return resolve();
    process.send(m, undefined, {}, () => resolve());
  });

async function main(): Promise<void> {
  // Hides Node's notice that its built-in SQLite is experimental, as the command does.
  process.removeAllListeners("warning");
  process.on("warning", (w) => {
    if (w.name === "ExperimentalWarning" && /SQLite/i.test(w.message)) return;
    console.warn(`${w.name}: ${w.message}`);
  });
  const options = JSON.parse(process.env.REVIEWIST_SERVE ?? "{}") as ServeOptions;
  const db = openDatabase();
  let closing = false;
  const close = async (code: number) => {
    if (closing) return;
    closing = true;
    await serving?.close().catch(() => {});
    db.close();
    process.exit(code);
  };
  // Ctrl+C reaches this process too; `reviewist dev` decides when to stop it.
  process.on("SIGINT", () => {});
  process.on("disconnect", () => void close(0));
  process.on("message", (m: ToWorker) => {
    if (m.type === "stop") void close(0);
    else if (m.type === "devRestarted" && serving) void tell({ type: "sessionAfter", value: serving.devRestarted() });
  });

  let serving: Awaited<ReturnType<typeof serve>> | undefined;
  try {
    serving = await serve(db, options, (why) => {
      void tell({ type: "restart", why }).then(() => close(0));
    });
  } catch (err) {
    // `reviewist dev` prints the reason; printing it here too showed it twice.
    if (!process.connected) say((err as Error).message);
    await tell({ type: "failed", message: (err as Error).message });
    db.close();
    process.exit(1);
  }
  await tell({ type: "sessionAfter", value: serving.sessionAfter() });
  await tell({ type: "ready", port: serving.port });
}

await main();
