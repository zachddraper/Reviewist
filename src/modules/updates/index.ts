/**
 * Public API of the updates module (step 7, decision 0013): the daily check for a published
 * release, Update with a way back, Skip, and Request support for a framework without a
 * profile. Its API answers in the full inbox on the PC only. The inbox's notice is in `client.ts`.
 */
export { installKind, installRelease, versionAt } from "./install.ts";
export type { InstallResult } from "./install.ts";
export { checkNow, newestRelease, offered } from "./releases.ts";
export type { Release } from "./releases.ts";
export { handleUpdates } from "./routes.ts";
export { releaseUpdates } from "./service.ts";
export type { ReleaseUpdates, UpdatesApi } from "./service.ts";
export { packageUrl, repository } from "./source.ts";
export { requestSupport, supportBody, supportIssueUrl, supportTitle } from "./support.ts";
export type { SupportAnswer, SupportRequest } from "./support.ts";
export type { UpdateState } from "./types.ts";
export { compareVersions, isNewer, parseVersion } from "./version.ts";
