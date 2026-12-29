/** The Report tab: Bug or Change, what happened, Point at it, the screenshot switch, Send; then Sent. */
import { useState } from "react";
import type { Feedback, PointResult, ReportKind } from "../../feedback/client.ts";
import { feedbackLimits } from "../../feedback/client.ts";
import { sendsOnEnter } from "../../../core/client/enter-sends.ts";
import { Segmented, Switch } from "./bits.tsx";
import type { Pieces } from "./context.ts";
import { AimIcon, CheckIcon, CloseIcon } from "./icons.tsx";

/** What the user is writing, kept while the sheet is closed so nothing typed is lost. */
export type Draft = { kind: ReportKind; text: string; mark?: PointResult; screenshot: boolean };
export const emptyDraft = (): Draft => ({ kind: "bug", text: "", screenshot: true });

/** "button “Pay now”" for an item; "an area" for a box. Page text is shown as text, never markup. */
export function describeMark(m: PointResult): string {
  if (m.kind === "box") return "an area";
  const tag = m.element.tagName.toLowerCase();
  const words = (m.element.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  return words ? `${tag} “${words}”` : tag;
}

const kinds = [
  { value: "bug", label: "Bug" },
  { value: "change", label: "Change" },
] as const;

export function ReportForm(p: {
  feedback: Feedback;
  pieces: Required<Pieces>;
  draft: Draft;
  setDraft(d: Draft): void;
  /** Hides the sheet while the user points, and gives back what they pointed at. */
  point(): Promise<PointResult | undefined>;
  onSent(): void;
}) {
  const { draft, setDraft } = p;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const canSend = !!draft.text.trim() && !busy;

  const pointNow = async () => {
    const mark = await p.point();
    if (mark) setDraft({ ...draft, mark });
  };
  const send = async () => {
    if (!canSend) return;
    setBusy(true);
    setError("");
    try {
      const m = draft.mark;
      const capture = await p.feedback.capture({
        ...(m ? { element: m.element, box: m.box, kind: m.kind } : {}),
        screenshot: p.pieces.screenshot && draft.screenshot,
      });
      await p.feedback.send({ kind: draft.kind, text: draft.text.trim(), capture });
      p.onSent();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="form">
      <Segmented label="Kind of report" options={kinds} value={draft.kind} onChange={(kind) => setDraft({ ...draft, kind })} />
      <textarea className="field" aria-label={draft.kind === "bug" ? "What went wrong?" : "What would you like changed?"}
        placeholder={draft.kind === "bug" ? "What went wrong?" : "What would you like changed?"} maxLength={feedbackLimits.text}
        enterKeyHint="send" value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })}
        onKeyDown={(e) => {
          // Enter sends the report and Shift+Enter is a new line, as in the reply box.
          if (!sendsOnEnter({ key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing, keyCode: e.nativeEvent.keyCode })) return;
          e.preventDefault();
          void send();
        }} />
      {p.pieces.pointAt &&
        (draft.mark ? (
          <div className="marked tint">
            <AimIcon />
            <span className="what">Marked: {describeMark(draft.mark)}</span>
            <button type="button" className="btn ghost" onClick={() => void pointNow()}>Redo</button>
            <button type="button" className="icon-btn" aria-label="Remove the mark" onClick={() => setDraft({ ...draft, mark: undefined })}>
              <CloseIcon />
            </button>
          </div>
        ) : (
          <button type="button" className="btn secondary wide" onClick={() => void pointNow()}>
            <AimIcon /> Point at it
          </button>
        ))}
      {p.pieces.screenshot && (
        <Switch label="Include a screenshot" note="What you typed in fields is hidden" checked={draft.screenshot}
          onChange={(screenshot) => setDraft({ ...draft, screenshot })} />
      )}
      {error && <p className="error" role="alert">{error}</p>}
      <button type="button" className="btn primary wide" disabled={!canSend} onClick={() => void send()}>
        {busy ? "Sending…" : "Send"}
      </button>
    </div>
  );
}

export function Sent(p: { inbox: boolean; onMine(): void; onDone(): void }) {
  return (
    <div className="sent" role="status">
      <div className="tick tint"><CheckIcon /></div>
      <h2>Thanks, it's sent</h2>
      {p.inbox && <p>You'll see the developer's replies under My reports.</p>}
      <div className="actions">
        {p.inbox && <button type="button" className="btn secondary" onClick={p.onMine}>See my reports</button>}
        <button type="button" className="btn primary" onClick={p.onDone}>Done</button>
      </div>
    </div>
  );
}
