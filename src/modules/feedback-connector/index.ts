/**
 * Public API of the feedback connector inside Reviewist: Claude's way into an app's reports.
 * The package's own entry is `server.ts` (`reviewist/feedback/connector`).
 */
export { claudeConnector } from "./server.ts";
export type { AccessStore, ClaudeConnectorOptions } from "./server.ts";
export { connectorSignIn } from "./sign-in.ts";
export type { Caller, SignInOptions } from "./sign-in.ts";
