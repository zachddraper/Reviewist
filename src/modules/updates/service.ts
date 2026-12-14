/**
 * Release updates for one running Reviewist process (decision 0013): the daily check, the
 * notice's state for the inbox, Update and Skip, and noticing a release that another Reviewist
 * process installed, so this one restarts into it.
 */
import type { Database } from "../../core/db/index.ts";
import { supervisorStamp } from "../../core/dev-update/index.ts";
import { getSetting } from "../settings/index.ts";
import { installing, installKind, installRelease, versionAt } from "./install.ts";
import { checkEvery, checkNow, due, offered, readRow, skip, updateRow } from "./releases.ts";
import type { UpdateState } from "./types.ts";

export type UpdatesApi = {
  state(): Promise<UpdateState>;
  /** Checks for a release now. */
  check(): Promise<UpdateState>;
  /** Starts installing the offered release; the page follows it through `state`. `wait` resolves once it's done. */
  install(version: string, options?: { wait?: boolean }): Promise<UpdateState>;
  skip(version: string): Promise<UpdateState>;
  /** Hides the last Update's result. */
  dismiss(): Promise<UpdateState>;
};

export type ReleaseUpdates = {
  api: UpdatesApi;
  /** Checks once a day while this process runs, for the process that has the inbox. */
  start(): void;
  stop(): void;
  /** On each page load of a connected app: restart into a release another process installed. */
  onPageLoad(): void;
  /** The supervisor's own files changed: `reviewist dev` needs restarting by hand. */
  restartByHand(): boolean;
};

export type ReleaseUpdatesOptions = {
  db: Database;
  /** The Reviewist package folder this process runs from. */
  root: string;
  log?: (text: string) => void;
  /** `supervisorStamp` when `reviewist dev` started, if this runs under it. */
  supervisorStarted?: string;
  /** Restarts this process's server into the code now on disk. Without it, says to restart. */
  restart?: (why: string) => void;
};

/** How often page loads may look at the disk and database for an installed release. */
const lookEvery = 10_000;

export function releaseUpdates(options: ReleaseUpdatesOptions): ReleaseUpdates {
  const { db, root } = options;
  const log = options.log ?? (() => {});
  const running = versionAt(root);
  let timer: NodeJS.Timeout | undefined;
  let checking: Promise<unknown> | undefined;
  let lastLook = 0;
  let byHand = false;

  const kind = () => installKind(root);
  const enabled = () => getSetting(db, "updates.check") === true;

  async function state(): Promise<UpdateState> {
    const row = readRow(db);
    const install = await kind();
    const available = install === "release" ? offered(db, running) : undefined;
    const result = row.result ? (JSON.parse(row.result) as UpdateState["result"]) : undefined;
    return {
      current: running,
      install,
      checking: enabled(),
      ...(row.checked_at ? { checkedAt: row.checked_at } : {}),
      ...(available ? { available: { version: available.version, notes: available.notes, ...(available.page ? { page: available.page } : {}) } } : {}),
      installing: installing(),
      ...(result ? { result } : {}),
    };
  }

  const checkIfDue = async () => {
    if (!enabled() || (await kind()) !== "release" || !due(db)) return;
    checking ??= checkNow(db).then((problem) => {
      if (problem) log(problem);
      const offer = offered(db, running);
      if (offer) log(`Reviewist ${offer.version} is out. Update it from the inbox.`);
    }).finally(() => (checking = undefined));
    await checking;
  };

  const api: UpdatesApi = {
    state,
    async check() {
      if ((await kind()) === "release") {
        const problem = await checkNow(db);
        if (problem) throw new Error(problem);
      }
      return state();
    },
    async install(version, installOptions) {
      if ((await kind()) !== "release") throw new Error("This Reviewist runs from a git checkout: update it with git.");
      const offer = offered(db, running);
      if (!offer || offer.version !== version) throw new Error(`${version} isn't the release on offer.`);
      if (installing()) throw new Error("Another Update is already running.");
      log(`Updating Reviewist to ${version}.`);
      const job = installRelease(root, offer.version, offer.url).then((r) => {
        log(r.text);
        updateRow(db, { result: JSON.stringify({ ok: r.ok, text: r.text, version: r.version }), ...(r.ok ? { installed_version: r.version } : {}) });
        if (!r.ok) return;
        if (options.restart) options.restart(`Reviewist ${r.version} was installed`);
        else log("Running reviewist dev processes switch to it on their next page load. Restart reviewist inbox if it runs on its own.");
      });
      if (installOptions?.wait) await job;
      // Let the page see that it started.
      else await new Promise((resolve) => setTimeout(resolve, 50));
      return state();
    },
    async skip(version) {
      skip(db, version);
      updateRow(db, { result: null });
      return state();
    },
    async dismiss() {
      updateRow(db, { result: null });
      return state();
    },
  };

  return {
    api,
    start() {
      if (timer) return;
      void checkIfDue();
      // Check again a day later, also when the PC stays on. Looks hourly, checks when due.
      timer = setInterval(() => void checkIfDue(), Math.min(checkEvery, 60 * 60 * 1000));
      timer.unref();
    },
    stop() {
      if (timer) clearInterval(timer);
      timer = undefined;
    },
    onPageLoad() {
      const now = Date.now();
      if (now - lastLook < lookEvery) return;
      lastLook = now;
      void checkIfDue();
      if (installing()) return;
      if (options.supervisorStarted) byHand = supervisorStamp(root) !== options.supervisorStarted;
      const onDisk = versionAt(root);
      if (onDisk !== running && readRow(db).installed_version === onDisk && options.restart) {
        options.restart(`Reviewist ${onDisk} was installed`);
      }
    },
    restartByHand: () => byHand,
  };
}
