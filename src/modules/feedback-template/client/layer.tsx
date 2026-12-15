/**
 * What floats over the app: the Report button, the report sheet (a bottom sheet on phones, a
 * popover above the button on wider screens) and the bar shown while the user points.
 */
import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PointResult } from "../../feedback/client.ts";
import { type Offset, spotFor } from "../placement.ts";
import type { FeedbackContext, SheetTab } from "./context.ts";
import { BubbleIcon, CloseIcon } from "./icons.tsx";
import { MyReports, useMine } from "./my-reports.tsx";
import { type Draft, emptyDraft, ReportForm, Sent } from "./report-form.tsx";

export type Placement = { offset?: Offset; side?: "left" | "right"; avoid?: string[] };

/** Where the button sits now, lifted above the app's bars named in `avoid`. */
function useSpot(placement: Placement, button: HTMLElement | null) {
  const [spot, setSpot] = useState({ bottom: 16, side: 16 });
  const { offset, side, avoid } = placement;
  const key = JSON.stringify([offset, side, avoid]);
  const measure = useCallback(() => {
    const rects: DOMRect[] = [];
    for (const selector of avoid ?? []) {
      try {
        for (const e of document.querySelectorAll(selector)) rects.push(e.getBoundingClientRect());
      } catch {
        // A selector the browser can't read is skipped.
      }
    }
    const width = button?.offsetWidth || 104;
    setSpot(spotFor({ ...(offset ? { offset } : {}), ...(side ? { side } : {}), width, view: { width: window.innerWidth, height: window.innerHeight }, avoid: rects }));
  }, [key, button]);
  useLayoutEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    const watch = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : undefined;
    for (const selector of avoid ?? []) {
      try {
        document.querySelectorAll(selector).forEach((e) => watch?.observe(e));
      } catch {
        // Skipped, as above.
      }
    }
    return () => {
      window.removeEventListener("resize", measure);
      watch?.disconnect();
    };
  }, [measure]);
  return spot;
}

export function Layer(p: { ctx: FeedbackContext; tab: SheetTab; setTab(t: SheetTab): void; placement: Placement }) {
  const { ctx } = p;
  const { feedback, pieces } = ctx;
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const spot = useSpot(p.placement, button);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [sent, setSent] = useState(false);
  const [pointing, setPointing] = useState<AbortController | undefined>();
  const [openId, setOpenId] = useState<string | undefined>();
  const mine = useMine(feedback, pieces.inbox && ctx.isOpen);
  const sheet = useRef<HTMLDivElement>(null);
  const tab = pieces.inbox ? p.tab : "report";

  // Escape closes the sheet (pointing handles its own Escape), and focus goes to the sheet when it opens.
  const { isOpen, close } = ctx;
  useEffect(() => {
    if (!isOpen || pointing) return;
    sheet.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      close();
      button?.focus({ preventScroll: true });
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [isOpen, close, pointing, button]);
  useEffect(() => {
    if (!ctx.isOpen) setSent(false);
  }, [ctx.isOpen]);

  const point = async (): Promise<PointResult | undefined> => {
    if (!feedback) return undefined;
    const ac = new AbortController();
    setPointing(ac);
    try {
      return await feedback.pointAt({ signal: ac.signal });
    } finally {
      setPointing(undefined);
    }
  };

  const style = { "--rvf-bottom": `${spot.bottom}px`, "--rvf-side": `${spot.side}px` } as CSSProperties;
  const sayPoint = matchMedia("(pointer: coarse)").matches ? "Tap what this is about, or hold and drag over an area" : "Click what this is about, or drag over an area. Esc cancels";

  return (
    <div className={p.placement.side === "left" ? "left" : "right"} style={style}>
      {pieces.button && !pointing && (
        <button ref={setButton} type="button" className="report-button" aria-expanded={ctx.isOpen} aria-haspopup="dialog"
          onClick={() => (ctx.isOpen ? ctx.close() : ctx.open())}>
          <BubbleIcon /> Report
        </button>
      )}
      {pointing && (
        <div className="pointing" role="status">
          <span className="say">{sayPoint}</span>
          <button type="button" onClick={() => pointing.abort()}><span>Cancel</span></button>
        </div>
      )}
      {ctx.isOpen && feedback && (
        <>
          <div className="scrim" hidden={!!pointing} onClick={ctx.close} />
          <div ref={sheet} className="sheet" role="dialog" aria-label="Report" tabIndex={-1} hidden={!!pointing}>
            <div className="grabber"><span /></div>
            <div className="head">
              <div className="tabs" role="tablist">
                <button type="button" role="tab" className="tab" aria-selected={tab === "report"} onClick={() => p.setTab("report")}>Report</button>
                {pieces.inbox && (
                  <button type="button" role="tab" className="tab" aria-selected={tab === "mine"} onClick={() => p.setTab("mine")}>
                    My reports{!!mine.reports?.length && <span className="n">{mine.reports.length}</span>}
                  </button>
                )}
              </div>
              <button type="button" className="icon-btn" aria-label="Close" onClick={ctx.close}><CloseIcon /></button>
            </div>
            {tab === "report" && (
              <div className="scroll">
                {sent ? (
                  <Sent inbox={pieces.inbox} onDone={ctx.close} onMine={() => {
                    setSent(false);
                    setOpenId(undefined);
                    p.setTab("mine");
                  }} />
                ) : (
                  <ReportForm feedback={feedback} pieces={pieces} draft={draft} setDraft={setDraft} point={point} onSent={() => {
                    setDraft(emptyDraft());
                    setSent(true);
                    void mine.reload();
                  }} />
                )}
              </div>
            )}
            {tab === "mine" && <MyReports feedback={feedback} mine={mine} openId={openId} setOpenId={setOpenId} />}
          </div>
        </>
      )}
    </div>
  );
}
