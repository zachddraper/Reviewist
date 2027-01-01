/**
 * The Claude connector for the developer's own server (`reviewist/feedback/connector`): one
 * standard `Request` in, `Response` out, like the feedback route. Claude signs in through the
 * app's own sign-in and then reads and answers its users' reports as that reviewer.
 * Uses only web standards, so it runs on Node and edge runtimes alike.
 */
import { createMcpHandler } from "@modelcontextprotocol/server";
import { type FeedbackPerson, type FeedbackStore, reportRules } from "../feedback/index.ts";
import { reportActions } from "./actions.ts";
import { connectorSignIn, type SignInOptions } from "./sign-in.ts";

export type { AccessStore } from "./access.ts";
export type { FeedbackPerson, FeedbackStore };

export type ClaudeConnectorOptions = SignInOptions & {
  /** The same store as the feedback route's. */
  store: FeedbackStore;
  /**
   * Whether Claude may reply to users, asking first. On by default. Turned off, there is no such
   * action at all, and Claude leaves drafts as internal notes.
   */
  replyToUsers?: boolean;
};

/** More than the longest reply takes, however it's written in JSON. */
const maxBody = 200_000;

/** The connector. Mount it on its own path and everything under it, such as `/api/feedback/claude`, for GET and POST. */
export function claudeConnector(options: ClaudeConnectorOptions): (request: Request) => Promise<Response> {
  const onError = options.onError ?? ((e: unknown) => console.error("[reviewist connector]", e));
  const rules = reportRules({ store: options.store, onError });
  const signIn = connectorSignIn({ ...options, onError });
  const replyToUsers = options.replyToUsers ?? true;

  const handler = createMcpHandler(
    ({ authInfo }) => {
      const person = authInfo?.extra?.person as FeedbackPerson | undefined;
      if (!person) throw new Error("The connector was asked to act for no one.");
      return reportActions({ rules, person, replyToUsers, onError });
    },
    // Requests Claude got wrong are answered, not the developer's problem; what fails in an action is reported there.
    { responseMode: "json", maxSubscriptions: 0, maxRequestBodySize: maxBody, onerror: () => {} },
  );

  return async (request) => {
    const caller = await signIn.handle(request);
    if (caller instanceof Response) return caller;
    try {
      const response = await handler.fetch(request, { authInfo: { token: "", clientId: caller.client, scopes: ["reports"], extra: { person: caller.person } } });
      response.headers.set("cache-control", "no-store");
      return response;
    } catch (e) {
      onError(e);
      return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32603, message: "Something went wrong in this app." } }, { status: 500 });
    }
  };
}
