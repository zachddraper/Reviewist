/** What the provider shares with every piece of the template. */
import { createContext, useContext } from "react";
import type { Feedback } from "../../feedback/client.ts";
import type { Theme } from "../theme.ts";

/** The template's pieces, each on by default. */
export type Pieces = {
  /** The floating Report button. Off: open the sheet from your own button with `useFeedback().open()`. */
  button?: boolean;
  /** The My reports tab: the user's own reports and replies. */
  inbox?: boolean;
  /** Point at it, in the report sheet. */
  pointAt?: boolean;
  /** The screenshot switch in the report sheet (on by default). Off: reports never carry a screenshot. */
  screenshot?: boolean;
};

export type SheetTab = "report" | "mine";

export type FeedbackContext = {
  /** False when the provider's `enabled` is off, or before the page has loaded. */
  ready: boolean;
  feedback: Feedback | undefined;
  pieces: Required<Pieces>;
  theme: Theme | undefined;
  /** Opens the report sheet, on the Report tab unless told otherwise. */
  open(tab?: SheetTab): void;
  close(): void;
  isOpen: boolean;
};

export const allPieces = (p: Pieces = {}): Required<Pieces> => ({
  button: p.button !== false,
  inbox: p.inbox !== false,
  pointAt: p.pointAt !== false,
  screenshot: p.screenshot !== false,
});

export const Context = createContext<FeedbackContext>({
  ready: false,
  feedback: undefined,
  pieces: allPieces(),
  theme: undefined,
  open: () => {},
  close: () => {},
  isOpen: false,
});

/** A request to another of the app's own routes, with the provider's `headers` and `fetch`. */
export type AppRequest = (input: string, init?: RequestInit) => Promise<Response>;

export const RequestContext = createContext<AppRequest>((input, init) => globalThis.fetch(input, init));

/** The template's state and the feedback package's calls (`send`, `mine`, `all`, ...), from any component under the provider. */
export const useFeedback = () => useContext(Context);
