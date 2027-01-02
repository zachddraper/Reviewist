/** Small shared pieces: status chip, segmented control, switch, screenshot with its popup, replies. */
import { type ReactNode, useEffect, useState } from "react";
import type { FeedbackReport, ReportReply } from "../../feedback/client.ts";
import { sendsOnEnter } from "../../../core/client/enter-sends.ts";
import { safePicture, when } from "../format.ts";
import { CloseIcon } from "./icons.tsx";

const statusClass: Record<string, string> = {
  New: "s-new",
  "Being looked at": "s-progress",
  "In progress": "s-progress",
  Fixed: "s-done",
  "Ready to check": "s-done",
  Closed: "s-done",
};

export const StatusChip = ({ status }: { status: string }) => <span className={`chip ${statusClass[status] ?? ""}`}>{status}</span>;

/** The status its user sees, whichever view the report came in. */
export const userStatus = (r: FeedbackReport) => ("userStatus" in r ? r.userStatus : r.status);

export const kindLabel = (k: string) => (k === "bug" ? "Bug" : "Change");

export function Segmented<T extends string>(p: { options: readonly { value: T; label: string }[]; value: T; onChange(v: T): void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={p.label}>
      {p.options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === p.value} onClick={() => p.onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch(p: { label: string; note?: string; checked: boolean; onChange(v: boolean): void }) {
  return (
    <div className="switch-row">
      <div className="label">
        <div>{p.label}</div>
        {p.note && <div className="small">{p.note}</div>}
      </div>
      <button type="button" className="switch" role="switch" aria-checked={p.checked} aria-label={p.label} onClick={() => p.onChange(!p.checked)}>
        <span className="track"><span className="knob" /></span>
      </button>
    </div>
  );
}

/** A screenshot that opens over everything when tapped. Shows nothing if it isn't a picture the template trusts. */
export function Screenshot({ src, big }: { src: string | undefined; big?: boolean }) {
  const [open, setOpen] = useState(false);
  const safe = safePicture(src);
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [open]);
  if (!safe) return null;
  return (
    <>
      <button type="button" className={big ? "shot big" : "shot"} aria-label="Screenshot, open it larger" onClick={() => setOpen(true)}>
        <img src={safe} alt="" />
      </button>
      {open && (
        <div className="lightbox" role="dialog" aria-label="Screenshot" onClick={(e) => e.target === e.currentTarget && setOpen(false)}>
          <img src={safe} alt="Screenshot" />
          <button type="button" className="icon-btn" aria-label="Close" onClick={() => setOpen(false)}>
            <CloseIcon />
          </button>
        </div>
      )}
    </>
  );
}

/** The replies on a report. `ownAuthor` marks the viewer's own; internal ones say so, and so do those an AI such as Claude wrote. */
export function Replies({ replies, ownAuthor, youLabel }: { replies: ReportReply[]; ownAuthor: ReportReply["author"]; youLabel?: string }) {
  if (!replies.length) return null;
  return (
    <div className="replies">
      {replies.map((r, i) => {
        const own = r.author === ownAuthor;
        return (
          <div key={i} className={own ? "reply own" : "reply"}>
            <div className="who">
              <b>{own && youLabel ? youLabel : r.by}</b>
              {r.author === "agent" && <span className="tag ai tint">AI</span>}
              <time dateTime={r.at}>{when(r.at)}</time>
              {r.visibility === "internal" && <span className="tag tint">Internal</span>}
            </div>
            <p>{r.text}</p>
          </div>
        );
      })}
    </div>
  );
}

/** A reply field and Send, kept at the bottom of a report. */
export function ReplyBox(p: { onSend(text: string): Promise<void>; children?: ReactNode }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      await p.onSend(text.trim());
      setText("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="reply-box">
      {p.children}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="send">
        <textarea className="field" rows={1} placeholder="Write a reply" aria-label="Reply" enterKeyHint="send" value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            // Enter sends and Shift+Enter is a new line, as in Reviewist's own reply boxes.
            if (!sendsOnEnter({ key: e.key, shiftKey: e.shiftKey, isComposing: e.nativeEvent.isComposing, keyCode: e.nativeEvent.keyCode })) return;
            e.preventDefault();
            void send();
          }} />
        <button type="button" className="btn primary" disabled={!text.trim() || busy} onClick={() => void send()}>
          Send
        </button>
      </div>
    </div>
  );
}
