/**
 * The updates API of the full inbox, on the PC only. The inbox server has already checked that
 * the request comes from its own page on this PC.
 *
 *   GET  updates           the notice: version running, release on offer, Update in progress
 *   POST updates/check     checks for a release now
 *   POST updates/install   { version } installs the release on offer, then Reviewist restarts
 *   POST updates/skip      { version } hides that version
 *   POST updates/dismiss   hides how the last Update went
 */
import type http from "node:http";
import { HttpError, readJson, sendJson } from "../../core/http.ts";
import type { UpdatesApi } from "./service.ts";
import { parseVersion } from "./version.ts";

const versionFrom = async (req: http.IncomingMessage) => {
  const v = ((await readJson(req)) as { version?: unknown } | null)?.version;
  if (typeof v !== "string" || !parseVersion(v)) throw new HttpError(400, "Say which version, such as 1.1.0.");
  return v;
};

/** Handles `updates...` below the inbox's /api/. Resolves false when `rest` isn't one of them. */
export async function handleUpdates(req: http.IncomingMessage, res: http.ServerResponse, rest: string, api: UpdatesApi | undefined): Promise<boolean> {
  if (rest !== "updates" && !rest.startsWith("updates/")) return false;
  if (!api) throw new HttpError(404, "Updates aren't available here.");
  if (rest === "updates") {
    if (req.method !== "GET") throw new HttpError(405, "Use GET.");
    sendJson(res, 200, await api.state());
    return true;
  }
  if (req.method !== "POST") throw new HttpError(405, "Use POST.");
  try {
    switch (rest) {
      case "updates/check":
        sendJson(res, 200, await api.check());
        return true;
      case "updates/install":
        sendJson(res, 200, await api.install(await versionFrom(req)));
        return true;
      case "updates/skip":
        sendJson(res, 200, await api.skip(await versionFrom(req)));
        return true;
      case "updates/dismiss":
        sendJson(res, 200, await api.dismiss());
        return true;
      default:
        throw new HttpError(404, "Not found");
    }
  } catch (err) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(409, (err as Error).message);
  }
}
