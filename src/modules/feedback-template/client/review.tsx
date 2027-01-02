/**
 * The review page: every user's reports, for the reviewers the developer's `identify` names
 * (the server checks; anyone else gets no data). Search and status chips follow the notes
 * panel's list rules. The list sits beside the open report when there's room (720 px), else one
 * at a time. Reviewers set the status and reply to the user or leave an internal note.
 */
import { type ReactNode, useCallback, useEffect, useMemo, useState } from "react";
import type { ReviewerReport } from "../../feedback/client.ts";
import { matchesSearch, statusChips } from "../../inbox/shared.ts";
import { statuses, type Visibility } from "../../notes/shared.ts";
import { when } from "../format.ts";
import { kindLabel, Replies, ReplyBox, Screenshot, Segmented, StatusChip } from "./bits.tsx";
import type { FeedbackContext } from "./context.ts";
import { BackIcon, SearchIcon } from "./icons.tsx";
import { ReportRow } from "./my-reports.tsx";

const chipOrder = ["New", "In progress", "Ready to check", "Won't do", "Closed"];
const visibilities = [
  { value: "public", label: "Visible to the user" },
  { value: "internal", label: "Internal note" },
] as const;

function useWidth(el: HTMLElement | null) {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const watch = typeof ResizeObserver === "function" ? new ResizeObserver(measure) : undefined;
    watch?.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      watch?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [el]);
  return width;
}

/** `claude` is the line about a connected Claude, when the app has the connector. */
export function Review({ ctx, claude }: { ctx: FeedbackContext; claude?: ReactNode }) {
  const { feedback } = ctx;
  const [reports, setReports] = useState<ReviewerReport[] | undefined>();
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("");
  const [openId, setOpenId] = useState<string | undefined>();
  const [visibility, setVisibility] = useState<Visibility>("public");
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  const wide = useWidth(box) >= 720;

  const load = useCallback(async () => {
    if (!feedback) return;
    try {
      const all = await feedback.all();
      setReports(all.sort((a, b) => b.createdAt.localeCompare(a.createdAt)));
      setError("");
    } catch (e) {
      const err = e as Error & { status?: number };
      setError(err.status === 403 || err.status === 401 ? "Only reviewers can see these reports." : err.message);
    }
  }, [feedback]);
  useEffect(() => {
    void load();
    const again = () => document.visibilityState === "visible" && void load();
    document.addEventListener("visibilitychange", again);
    return () => document.removeEventListener("visibilitychange", again);
  }, [load]);

  const found = useMemo(
    () => (reports ?? []).filter((r) => matchesSearch(search, [r.text, r.user.name, r.user.id, r.page, r.status, r.userStatus, kindLabel(r.kind)])),
    [reports, search],
  );
  const shown = filter ? found.filter((r) => r.status === filter) : found;
  // On a wide page the first report opens beside the list.
  const open = reports?.find((r) => r.id === openId) ?? (wide ? shown[0] : undefined);

  const replace = (r: ReviewerReport) => setReports((all) => all?.map((x) => (x.id === r.id ? r : x)));
  const act = async (work: () => Promise<ReviewerReport>) => {
    try {
      replace(await work());
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const side = (
    <div className="side" hidden={!wide && !!openId}>
      <div className="rhead">
        <h2>Feedback {reports && <span>{reports.length === 1 ? "1 report" : `${reports.length} reports`}</span>}</h2>
        {claude}
        <div className="search">
          <SearchIcon />
          <input className="field" type="search" placeholder="Search reports" aria-label="Search reports" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="chips">
          {statusChips(found, chipOrder, (r) => r.status, filter).map(({ status, count }) => (
            <button key={status || "all"} type="button" className="fchip" aria-pressed={filter === status}
              onClick={() => setFilter(filter === status && status ? "" : status)}>
              {status || "All"} <span className="n">{count}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="scroll">
        {error && <p className="failed" role="alert">{error}</p>}
        {!error && !reports && <p className="empty">Loading…</p>}
        {reports && shown.length === 0 && <p className="empty">{search || filter ? "No reports match." : "No reports yet."}</p>}
        <div className="list">
          {shown.map((r) => (
            <ReportRow key={r.id} r={r} status={r.status} who={r.user.name ?? r.user.id} current={open?.id === r.id} onOpen={() => setOpenId(r.id)} />
          ))}
        </div>
      </div>
    </div>
  );

  const main = open && (
    <div className="main" hidden={!wide && !openId}>
      <div className="scroll">
        <div className="detail">
          {!wide && <button type="button" className="back" onClick={() => setOpenId(undefined)}><BackIcon /> All reports</button>}
          <div className="who-line">
            <div className="name">
              <b>{open.user.name ?? open.user.id}</b>
              <span className="small">{kindLabel(open.kind)} · user {open.user.id} · {when(open.createdAt)}</span>
            </div>
            <select className="field" aria-label="Status" value={open.status}
              onChange={(e) => void act(() => feedback!.setStatus(open.id, e.target.value as ReviewerReport["status"]))}>
              {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <p className="text">{open.text}</p>
          <dl className="facts">
            {open.page && <><dt>Page</dt><dd>{open.page}</dd></>}
            {open.device && <><dt>Device</dt><dd>{open.device}</dd></>}
            {open.appVersion && <><dt>App version</dt><dd>{open.appVersion}</dd></>}
            {open.mark?.selector && <><dt>Marked</dt><dd>{open.mark.selector}</dd></>}
            <dt>User sees</dt><dd><StatusChip status={open.userStatus} /></dd>
          </dl>
          <Screenshot src={open.screenshot} big />
          {!!open.errors?.length && (
            <div className="errors">
              <h3>Recent errors ({open.errors.length})</h3>
              <pre>{open.errors.map((e) => [e.message, e.stack].filter(Boolean).join("\n")).join("\n\n")}</pre>
            </div>
          )}
          <Replies replies={open.replies} ownAuthor="developer" />
        </div>
      </div>
      <ReplyBox onSend={(text) => act(async () => (await feedback!.reply(open.id, text, { visibility })) as ReviewerReport)}>
        <Segmented<Visibility> label="Who sees the reply" options={visibilities} value={visibility} onChange={setVisibility} />
      </ReplyBox>
    </div>
  );

  return (
    <div ref={setBox} className={wide ? "review" : "review narrow"}>
      {side}
      {main}
    </div>
  );
}

