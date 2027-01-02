/**
 * `reviewist/feedback/react`: the feedback package's optional template for React apps (v1.1).
 * Everything mounts in one place, `<FeedbackProvider>`, outside the app's page code, so the app
 * works the same with it, without it, or with `enabled` off; removing it is deleting that one
 * mount (decision 0025). Each piece can be switched off, and the look is set through `theme`.
 *
 *   <FeedbackProvider endpoint="/api/feedback" offset={{ bottom: 84 }} avoid={["nav.tabs"]}>
 *     {children}
 *   </FeedbackProvider>
 *
 * Reviewers' page: put `<FeedbackReview />` on a route of your own; the server decides who
 * sees what. `<FeedbackInbox />` puts a user's own reports on a page, such as their account.
 */
import { type CSSProperties, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createFeedback, type Feedback, type FeedbackOptions } from "../feedback/client.ts";
import type { Offset } from "./placement.ts";
import type { Theme } from "./theme.ts";
import { allPieces, type AppRequest, Context, type FeedbackContext, type Pieces, RequestContext, type SheetTab, useFeedback } from "./client/context.ts";
import { ClaudeBar } from "./client/claude-bar.tsx";
import { Layer } from "./client/layer.tsx";
import { MyReports, useMine } from "./client/my-reports.tsx";
import { Review } from "./client/review.tsx";
import { hostAttribute, isTemplateNode, useFloatingHost, useShadowRoot } from "./client/shadow.ts";

export { useFeedback };
export type { FeedbackContext, Offset, Pieces, SheetTab, Theme };
export type { ThemeColors } from "./theme.ts";

export type FeedbackProviderProps = FeedbackOptions & {
  children?: ReactNode;
  /** Off: only the app renders, and nothing of the template loads or listens. Default on. */
  enabled?: boolean;
  /** Switch pieces off: `button`, `inbox`, `pointAt`, `screenshot`. All on by default. */
  pieces?: Pieces;
  theme?: Theme;
  /** Extra room from the window's edges for the Report button, such as the height of your tab bar. */
  offset?: Offset;
  /** Which bottom corner the button sits in. Default right. */
  side?: "left" | "right";
  /** CSS selectors of your own fixed bars and buttons; the Report button sits above any it would cover. */
  avoid?: string[];
};

export function FeedbackProvider(props: FeedbackProviderProps) {
  const { children, enabled = true } = props;
  const latest = useRef(props);
  latest.current = props;
  const [feedback, setFeedback] = useState<Feedback | undefined>();
  const [isOpen, setOpen] = useState(false);
  const [tab, setTab] = useState<SheetTab>("report");

  const request: AppRequest = useCallback(async (input, init) => {
    const { headers, fetch: own } = latest.current;
    const extra = (typeof headers === "function" ? await headers() : headers) ?? {};
    return (own ?? globalThis.fetch)(input, { credentials: "same-origin", ...init, headers: { accept: "application/json", ...(init?.headers as Record<string, string> | undefined), ...extra } });
  }, []);

  // One feedback instance while enabled. Headers, fetch and ignore are read when used, so
  // passing new functions on every render doesn't start it again.
  const { endpoint, appVersion, errors, hideText } = props;
  useEffect(() => {
    if (!enabled) return;
    const f = createFeedback({
      ...(endpoint ? { endpoint } : {}),
      ...(appVersion ? { appVersion } : {}),
      ...(errors === false ? { errors } : {}),
      ...(hideText === false ? { hideText } : {}),
      headers: async () => {
        const h = latest.current.headers;
        return (typeof h === "function" ? await h() : h) ?? {};
      },
      fetch: (input, init) => (latest.current.fetch ?? globalThis.fetch)(input, init),
      ignore: (n) => isTemplateNode(n) || !!latest.current.ignore?.(n),
    });
    setFeedback(f);
    return () => {
      f.stop();
      setFeedback(undefined);
      setOpen(false);
    };
  }, [enabled, endpoint, appVersion, errors, hideText]);

  const open = useCallback((t: SheetTab = "report") => {
    setTab(t);
    setOpen(true);
  }, []);
  const close = useCallback(() => setOpen(false), []);
  const pieceKey = JSON.stringify(props.pieces ?? {});
  // Keyed on the switches' values, so a new object with the same switches changes nothing.
  const pieces = useMemo(() => allPieces(props.pieces), [pieceKey]);
  const ctx: FeedbackContext = useMemo(
    () => ({ ready: !!feedback, feedback, pieces, theme: props.theme, open, close, isOpen }),
    [feedback, pieces, props.theme, open, close, isOpen],
  );

  const host = useFloatingHost(!!feedback, isOpen);
  const root = useShadowRoot(host, props.theme);
  const placement = { ...(props.offset ? { offset: props.offset } : {}), ...(props.side ? { side: props.side } : {}), ...(props.avoid ? { avoid: props.avoid } : {}) };
  return (
    <Context.Provider value={ctx}>
      <RequestContext.Provider value={request}>{children}</RequestContext.Provider>
      {root && feedback && createPortal(<Layer ctx={ctx} tab={tab} setTab={setTab} placement={placement} />, root)}
    </Context.Provider>
  );
}

/** A piece placed in the page, in a shadow root of its own. */
function Inline({ className, style, children }: { className?: string; style?: CSSProperties; children: (ctx: FeedbackContext) => ReactNode }) {
  const ctx = useFeedback();
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const root = useShadowRoot(host, ctx.theme);
  if (!ctx.ready) return null;
  return (
    <div ref={setHost} className={className} style={{ display: "block", height: "100%", ...style }} {...{ [hostAttribute]: "" }}>
      {root && createPortal(children(ctx), root)}
    </div>
  );
}

export type PlacedProps = { className?: string; style?: CSSProperties };

export type FeedbackReviewProps = PlacedProps & {
  /**
   * Your Claude connector's route (`reviewist/feedback/connector`), such as "/api/feedback/claude".
   * While the reviewer has Claude connected, the page then says so and has Disconnect. Default: off.
   */
  claude?: string;
};

/** The review page's content: every report, for reviewers only. Place it on a route of your own. */
export function FeedbackReview({ claude, ...placed }: FeedbackReviewProps) {
  const request = useContext(RequestContext);
  return <Inline {...placed}>{(ctx) => <Review ctx={ctx} claude={claude ? <ClaudeBar route={claude} request={request} /> : undefined} />}</Inline>;
}

/** The signed-in user's own reports and replies, placed in a page, such as their account page. */
export function FeedbackInbox(props: PlacedProps) {
  return <Inline {...props}>{(ctx) => <InlineInbox ctx={ctx} />}</Inline>;
}

function InlineInbox({ ctx }: { ctx: FeedbackContext }) {
  const mine = useMine(ctx.feedback, true);
  const [openId, setOpenId] = useState<string | undefined>();
  if (!ctx.feedback) return null;
  return (
    <div className="inline">
      <div className="rhead"><h2>My reports {mine.reports && <span>{mine.reports.length}</span>}</h2></div>
      <MyReports feedback={ctx.feedback} mine={mine} openId={openId} setOpenId={setOpenId} />
    </div>
  );
}
