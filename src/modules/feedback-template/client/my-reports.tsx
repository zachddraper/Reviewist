/** The user's inbox: their own reports (the server checks it), each with its status and the developer's replies. */
import { useCallback, useEffect, useState } from "react";
import type { Feedback, FeedbackReport } from "../../feedback/client.ts";
import { firstLine, plural, when } from "../format.ts";
import { kindLabel, Replies, ReplyBox, Screenshot, StatusChip, userStatus } from "./bits.tsx";
import { BackIcon } from "./icons.tsx";

const newestFirst = (a: FeedbackReport, b: FeedbackReport) => b.createdAt.localeCompare(a.createdAt);

/** Loads the user's reports; `reload` after sending one. */
export function useMine(feedback: Feedback | undefined, on: boolean) {
  const [reports, setReports] = useState<FeedbackReport[] | undefined>();
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    if (!feedback || !on) return;
    try {
      setReports((await feedback.mine()).sort(newestFirst));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, [feedback, on]);
  useEffect(() => void reload(), [reload]);
  return { reports, error, reload };
}

export function ReportRow({ r, status, current, onOpen, who }: { r: FeedbackReport; status: string; current?: boolean; onOpen(): void; who?: string }) {
  const replies = r.replies.length;
  const meta = [who, kindLabel(r.kind), when(r.createdAt), replies ? plural(replies, "reply", "replies") : ""].filter(Boolean).join(" · ");
  return (
    <button type="button" className="row" aria-current={current || undefined} onClick={onOpen}>
      <span className="top">
        <span className="title">{firstLine(r.text)}</span>
        <StatusChip status={status} />
      </span>
      <span className="small">{meta}</span>
    </button>
  );
}

/** The list, or one report with its replies and a reply box. */
export function MyReports(p: { feedback: Feedback; mine: ReturnType<typeof useMine>; openId?: string; setOpenId(id?: string): void }) {
  const { reports, error, reload } = p.mine;
  const open = p.openId ? reports?.find((r) => r.id === p.openId) : undefined;
  if (p.openId && open) {
    return (
      <>
        <div className="scroll">
          <div className="report">
            <button type="button" className="back" onClick={() => p.setOpenId(undefined)}><BackIcon /> My reports</button>
            <div className="line">
              <StatusChip status={userStatus(open)} />
              <span className="small">{kindLabel(open.kind)} · {when(open.createdAt)}</span>
            </div>
            <p className="text">{open.text}</p>
            <Screenshot src={open.screenshot} />
            <Replies replies={open.replies} ownAuthor="user" youLabel="You" />
          </div>
        </div>
        <ReplyBox onSend={async (text) => {
          await p.feedback.reply(open.id, text);
          await reload();
        }} />
      </>
    );
  }
  return (
    <div className={reports?.length ? "scroll" : "scroll center"}>
      {error && <p className="failed" role="alert">{error}</p>}
      {!error && !reports && <p className="empty">Loading…</p>}
      {reports?.length === 0 && <p className="empty">No reports yet. What you send shows here, with the developer's replies.</p>}
      {!!reports?.length && (
        <div className="list">
          {reports.map((r) => <ReportRow key={r.id} r={r} status={userStatus(r)} onOpen={() => p.setOpenId(r.id)} />)}
        </div>
      )}
    </div>
  );
}
