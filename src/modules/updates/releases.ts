/**
 * Checking for a published release, at most once a day, and remembering what was found and
 * which version the owner skipped. Release notes are text from GitHub: shown as plain text only.
 */
import type { Database } from "../../core/db/index.ts";
import { packageName, releasesUrl } from "./source.ts";
import { isNewer, parseVersion } from "./version.ts";

export const checkEvery = 24 * 60 * 60 * 1000;
const maxNotes = 20_000;

export type Release = { version: string; notes: string; url: string; page?: string };

export type UpdatesRow = {
  checked_at: string | null;
  latest_version: string | null;
  latest_notes: string | null;
  latest_url: string | null;
  latest_page: string | null;
  skipped_version: string | null;
  installed_version: string | null;
  result: string | null;
};

export function readRow(db: Database): UpdatesRow {
  return db.prepare("SELECT * FROM updates WHERE id = 1").get() as UpdatesRow;
}

export function updateRow(db: Database, values: Partial<UpdatesRow>): void {
  const keys = Object.keys(values) as (keyof UpdatesRow)[];
  if (!keys.length) return;
  db.prepare(`UPDATE updates SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE id = 1`).run(...keys.map((k) => values[k] ?? null));
}

type GithubRelease = {
  tag_name?: unknown;
  draft?: unknown;
  prerelease?: unknown;
  body?: unknown;
  html_url?: unknown;
  assets?: { name?: unknown; browser_download_url?: unknown }[];
};

/** The newest published release that carries its package, from GitHub's list. */
export function newestRelease(list: unknown): Release | undefined {
  if (!Array.isArray(list)) throw new Error("GitHub's answer wasn't a list of releases.");
  let best: Release | undefined;
  for (const r of list as GithubRelease[]) {
    if (r.draft === true || r.prerelease === true || typeof r.tag_name !== "string") continue;
    const version = r.tag_name.replace(/^v/, "");
    if (!parseVersion(version)) continue;
    const asset = r.assets?.find((a) => a.name === packageName(version));
    const url = typeof asset?.browser_download_url === "string" ? asset.browser_download_url : undefined;
    if (!url || !/^https:\/\//.test(url)) continue;
    if (best && !isNewer(version, best.version)) continue;
    const notes = typeof r.body === "string" ? r.body.slice(0, maxNotes) : "";
    const page = typeof r.html_url === "string" && /^https:\/\/github\.com\//.test(r.html_url) ? r.html_url : undefined;
    best = { version, notes, url, ...(page ? { page } : {}) };
  }
  return best;
}

export async function fetchNewestRelease(): Promise<Release | undefined> {
  const res = await fetch(releasesUrl(), {
    headers: { accept: "application/vnd.github+json", "user-agent": "reviewist" },
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`GitHub answered ${res.status}.`);
  return newestRelease(await res.json());
}

/** Checks now, and remembers what was found. Never throws; resolves with a problem in words. */
export async function checkNow(db: Database): Promise<string | undefined> {
  try {
    const r = await fetchNewestRelease();
    updateRow(db, {
      checked_at: new Date().toISOString(),
      latest_version: r?.version ?? null,
      latest_notes: r?.notes ?? null,
      latest_url: r?.url ?? null,
      latest_page: r?.page ?? null,
    });
    return undefined;
  } catch (err) {
    // A failed check counts as one, so a PC without internet doesn't try on every page load.
    updateRow(db, { checked_at: new Date().toISOString() });
    return `Couldn't check for a new Reviewist: ${(err as Error).message}`;
  }
}

/** Whether a day has passed since the last check. */
export function due(db: Database, now = Date.now()): boolean {
  const at = readRow(db).checked_at;
  return !at || now - Date.parse(at) >= checkEvery || Number.isNaN(Date.parse(at));
}

/** The release to offer: newer than this one, and not skipped. */
export function offered(db: Database, current: string): Release | undefined {
  const row = readRow(db);
  if (!row.latest_version || !row.latest_url || !isNewer(row.latest_version, current)) return undefined;
  if (row.skipped_version === row.latest_version) return undefined;
  return { version: row.latest_version, notes: row.latest_notes ?? "", url: row.latest_url, ...(row.latest_page ? { page: row.latest_page } : {}) };
}

/** Skip hides that version only; a newer one is offered again. */
export function skip(db: Database, version: string): void {
  if (!parseVersion(version)) throw new Error(`${version} isn't a version.`);
  updateRow(db, { skipped_version: version });
}
