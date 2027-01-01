/**
 * Public API of the feedback connector inside Reviewist: Claude's sign-in to an app's reports.
 * The package's own entry, with the actions Claude can use, comes in the plan's step 4.
 */
export type { AccessStore } from "./access.ts";
export { connectorSignIn } from "./sign-in.ts";
export type { Caller, SignInOptions } from "./sign-in.ts";
