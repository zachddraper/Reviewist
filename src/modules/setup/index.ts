/** Public API of the setup module: connecting a project and its framework profile. */
import type { Database } from "../../core/db/index.ts";
import { getSetting } from "../settings/index.ts";
import type { App } from "./apps.ts";
import { type Profile, type ProfileId, profiles } from "./profiles.ts";

export { checkAbbreviation, suggestAbbreviation } from "./abbreviation.ts";
export { findAppByAbbreviation, findAppByDir, listApps, recordPort } from "./apps.ts";
export type { App } from "./apps.ts";
export { appFor, connect, disconnect, isWrapped, planConnect, refreshFrameworks, SetupError, unwrap } from "./connect.ts";
export type { ConnectPlan } from "./connect.ts";
export { detectFramework } from "./detect.ts";
export type { Detected } from "./detect.ts";
export { profiles } from "./profiles.ts";
export type { DevServerLaunch, Profile, ProfileId } from "./profiles.ts";

/** The profile in effect for an app: the setup.profile setting, else the one detected. */
export function profileFor(db: Database, app: App): Profile {
  const chosen = getSetting(db, "setup.profile", app.id);
  return profiles[chosen === "auto" ? app.framework : (chosen as ProfileId)];
}
