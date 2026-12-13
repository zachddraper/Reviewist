/**
 * The full inbox on the PC: every connected app's notes, with sorting and filtering by app,
 * version, status and tag, and everything a note can have done to it. Hand edits to NOTE.md
 * files show up on the next refresh, every few seconds.
 */
import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type { InboxApp, InboxData, NoteSummary, NoteView } from "../../types.ts";
import { api } from "./api.ts";

const statuses = ["New", "In progress", "Ready to check", "Won't do", "Closed"] as const;
const settable = ["New", "In progress", "Ready to check", "Won't do"] as const;
const tagNames = ["Bug", "Idea", "Confusing", "Wording"] as const;
type SortKey = "id" | "title" | "app" | "version" | "status" | "tags";
type Filters = { app: string; version: string; status: string; tag: string; search: string };

const numberOf = (id: string) => Number(id.split("-")[1] ?? 0);
const compareText = (a = "", b = "") => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

function sortNotes(notes: NoteSummary[], key: SortKey, desc: boolean): NoteSummary[] {
  const by: Record<SortKey, (a: NoteSummary, b: NoteSummary) => number> = {
    id: (a, b) => compareText(a.app, b.app) || numberOf(a.id) - numberOf(b.id),
    title: (a, b) => compareText(a.title, b.title),
    app: (a, b) => compareText(a.app, b.app),
    version: (a, b) => compareText(a.appVersion, b.appVersion),
    status: (a, b) => statuses.indexOf(a.status) - statuses.indexOf(b.status),
    tags: (a, b) => compareText(a.tags.join(","), b.tags.join(",")),
  };
  const sorted = [...notes].sort((a, b) => by[key](a, b) || numberOf(a.id) - numberOf(b.id));
  return desc ? sorted.reverse() : sorted;
}

/** Search accepts a note ID in full or short (FB-42, or 42), or words in the title. */
function matchesSearch(n: NoteSummary, search: string): boolean {
  const q = search.trim().toLowerCase();
  if (!q) return true;
  const ref = /^(?:([a-z][a-z0-9]*)-)?0*(\d{1,6})$/.exec(q);
  if (ref) return (!ref[1] || ref[1] === n.app.toLowerCase()) && numberOf(n.id) === Number(ref[2]);
  return n.title.toLowerCase().includes(q) || n.id.toLowerCase().includes(q);
}

const chipClass = (status: string) => `chip s-${status.toLowerCase().replace(/[^a-z]+/g, "-")}`;
const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

function Inbox() {
  const [data, setData] = useState<InboxData>({ apps: [], notes: [] });
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [closed, setClosed] = useState(false);
  const [filters, setFilters] = useState<Filters>({ app: "", version: "", status: "", tag: "", search: "" });
  const [sort, setSort] = useState<{ key: SortKey; desc: boolean }>({ key: "id", desc: true });
  const [selected, setSelected] = useState<string | undefined>();
  const [tick, setTick] = useState(0);

  const refresh = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    let live = true;
    api.inbox(closed).then(
      (d) => live && (setData(d), setError(""), setLoaded(true)),
      (e: Error) => live && setError(e.message),
    );
    return () => void (live = false);
  }, [closed, tick]);
  useEffect(() => {
    const timer = setInterval(() => document.visibilityState === "visible" && refresh(), 4000);
    window.addEventListener("focus", refresh);
    return () => (clearInterval(timer), window.removeEventListener("focus", refresh));
  }, [refresh]);

  const versions = useMemo(() => [...new Set(data.notes.map((n) => n.appVersion).filter((v): v is string => !!v))].sort(compareText), [data]);
  const shown = useMemo(() => {
    const f = filters;
    const list = data.notes.filter(
      (n) =>
        n.archived === closed &&
        (!f.app || n.app === f.app) &&
        (!f.version || n.appVersion === f.version) &&
        (!f.status || n.status === f.status) &&
        (!f.tag || n.tags.includes(f.tag)) &&
        matchesSearch(n, f.search),
    );
    return sortNotes(list, sort.key, sort.desc);
  }, [data, filters, sort, closed]);

  const set = (k: keyof Filters) => (e: { target: { value: string } }) => setFilters({ ...filters, [k]: e.target.value });
  const header = (key: SortKey, label: string) => (
    <th aria-sort={sort.key === key ? (sort.desc ? "descending" : "ascending") : "none"}>
      <button type="button" onClick={() => setSort({ key, desc: sort.key === key ? !sort.desc : false })}>
        {label}
        {sort.key === key ? (sort.desc ? " ↓" : " ↑") : ""}
      </button>
    </th>
  );
  const appByAbbr = new Map(data.apps.map((a) => [a.abbreviation, a]));
  const clearable = filters.app ? appByAbbr.get(filters.app) : undefined;

  async function clearArchive(app: InboxApp) {
    if (!window.confirm(`Delete ${app.archived} closed note${app.archived === 1 ? "" : "s"} of ${app.name} for good? This can't be undone.`)) return;
    try {
      await api.clearArchive(app.abbreviation, app.archived);
    } catch (e) {
      window.alert((e as Error).message);
    }
    refresh();
  }

  return (
    <div className="inbox">
      <header>
        <h1>Inbox</h1>
        <input type="search" placeholder="Search, or a note ID such as FB-42" value={filters.search} onChange={set("search")} aria-label="Search" />
        <div className="tabs" role="tablist" aria-label="Notes">
          {([[false, "Open"], [true, "Archived"]] as const).map(([value, label]) => (
            <button key={label} type="button" role="tab" aria-selected={closed === value} className={closed === value ? "tab on" : "tab"} onClick={() => (setClosed(value), setSelected(undefined))}>
              {label}
              {loaded && <span className="count">{value ? data.apps.reduce((sum, app) => sum + app.archived, 0) : data.notes.filter((n) => !n.archived).length}</span>}
            </button>
          ))}
        </div>
      </header>
      <div className="filters">
        <select value={filters.app} onChange={set("app")} aria-label="App">
          <option value="">All apps</option>
          {data.apps.map((a) => (
            <option key={a.abbreviation} value={a.abbreviation}>
              {a.name} ({a.abbreviation})
            </option>
          ))}
        </select>
        <select value={filters.version} onChange={set("version")} aria-label="Version">
          <option value="">All versions</option>
          {versions.map((v) => (
            <option key={v}>{v}</option>
          ))}
        </select>
        <select value={filters.status} onChange={set("status")} aria-label="Status">
          <option value="">All statuses</option>
          {statuses.filter((s) => (closed ? s === "Closed" : s !== "Closed")).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select value={filters.tag} onChange={set("tag")} aria-label="Tag">
          <option value="">All tags</option>
          {tagNames.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
        <span className="count">
          {shown.length} note{shown.length === 1 ? "" : "s"}
        </span>
        {closed && clearable && clearable.archived > 0 && (
          <button type="button" className="danger" onClick={() => void clearArchive(clearable)}>
            Clear {clearable.abbreviation} archive ({clearable.archived})
          </button>
        )}
      </div>
      {error && <div className="error banner">{error}</div>}
      <main className={selected ? "with-detail" : ""}>
        <div className="table-wrap">
          {loaded && data.apps.length === 0 ? (
            <p className="empty">No apps are connected yet. Run reviewist connect in a project.</p>
          ) : loaded && shown.length === 0 ? (
            <p className="empty">No notes match.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  {header("id", "ID")}
                  {header("title", "Note")}
                  {header("app", "App")}
                  {header("version", "Version")}
                  {header("status", "Status")}
                  {header("tags", "Tags")}
                </tr>
              </thead>
              <tbody>
                {shown.map((n) => (
                  <tr
                    key={n.id}
                    className={`${n.id === selected ? "selected" : ""} ${n.problem ? "unreadable" : ""}`}
                    onClick={() => setSelected(n.id)}
                    tabIndex={0}
                    onKeyDown={(e) => e.key === "Enter" && setSelected(n.id)}
                  >
                    <td className="id">{n.id}</td>
                    <td className="title">
                      {n.problem ? (
                        <>
                          <span className="chip bad">Can't be read</span> {n.problem}
                        </>
                      ) : (
                        n.title
                      )}
                      {n.outdated && <span className="chip outdated">May be outdated</span>}
                    </td>
                    <td>{n.app}</td>
                    <td>{n.appVersion ?? ""}</td>
                    <td>{!n.problem && <span className={chipClass(n.status)}>{n.status}</span>}</td>
                    <td>{n.tags.join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {selected && (
          <Detail key={selected} id={selected} app={appByAbbr.get(selected.split("-")[0] ?? "")} tick={tick} onChange={refresh} onClose={() => setSelected(undefined)} />
        )}
      </main>
    </div>
  );
}

function Detail(props: { id: string; app?: InboxApp; tick: number; onChange(): void; onClose(): void }) {
  const { id, app } = props;
  const [note, setNote] = useState<NoteView | undefined>();
  const [error, setError] = useState("");
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  // Bumped by each change, so a refresh that started before it can't show the note as it was.
  const changes = useRef(0);

  useEffect(() => {
    let live = true;
    const at = changes.current;
    api.get(id).then(
      (n) => live && at === changes.current && (setNote(n), setError("")),
      (e: Error) => live && setError(e.message),
    );
    return () => void (live = false);
  }, [id, props.tick]);

  async function run(work: () => Promise<NoteView | undefined>, clearReply = false) {
    setBusy(true);
    setError("");
    changes.current++;
    try {
      const n = await work();
      if (n) setNote(n);
      if (clearReply) setReply("");
      props.onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const canReopen = note && (note.archived || note.status === "Ready to check" || note.status === "Won't do");
  const showMe = note && !note.archived && app?.showUrl && app.running;
  const showMeWhy = !note ? "" : note.archived ? "Reopen it to show it on the page." : !app?.showUrl || !app.running ? `Start ${app?.name ?? "the app"} with npm run dev first.` : "";

  return (
    <aside className="detail" aria-label={`Note ${id}`}>
      <div className="detail-head">
        <strong>{id}</strong>
        <button type="button" className="icon" aria-label="Close" onClick={props.onClose}>
          ×
        </button>
      </div>
      {error && <div className="error">{error}</div>}
      {note && (
        <div className="detail-body">
          <h2>{note.title}</h2>
          <div className="chips">
            <span className={chipClass(note.status)}>{note.status}</span>
            {note.archived && <span className="chip">Archived</span>}
            {note.outdated && <span className="chip outdated" title="The marked file changed since this note's commit.">May be outdated</span>}
            {note.tags.map((t) => (
              <span key={t} className="chip">
                {t}
              </span>
            ))}
          </div>
          <dl>
            {app && (<><dt>App</dt><dd>{app.name} ({app.abbreviation})</dd></>)}
            {note.page && (<><dt>Page</dt><dd>{note.page}</dd></>)}
            {note.device && (<><dt>Device</dt><dd>{note.device}</dd></>)}
            {note.appVersion && (<><dt>Version</dt><dd>{note.appVersion}</dd></>)}
            {note.commit && (<><dt>Commit</dt><dd>{note.commit}</dd></>)}
          </dl>
          <p className="text">{note.text}</p>
          <div className="actions">
            {!note.archived && (
              <select
                aria-label="Status"
                value={settable.includes(note.status as (typeof settable)[number]) ? note.status : ""}
                disabled={busy}
                onChange={(e) => void run(() => api.status(id, e.target.value))}
              >
                {settable.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            )}
            <button type="button" disabled={busy || !showMe} title={showMeWhy} onClick={() => app?.showUrl && window.open(app.showUrl + encodeURIComponent(id), "_blank")}>
              Show me
            </button>
            {!note.archived && (
              <button type="button" disabled={busy} onClick={() => void run(() => api.close(id))}>
                Close note
              </button>
            )}
          </div>
          {note.screenshot && (
            <a href={api.screenshot(id)} target="_blank" rel="noreferrer">
              <img src={api.screenshot(id)} alt={`Screenshot of ${id}`} />
            </a>
          )}
          {note.codeLocation && (
            <section>
              <h3>Code location</h3>
              <pre>{note.codeLocation}</pre>
            </section>
          )}
          {note.snippet && (
            <details>
              <summary>Snippet</summary>
              <pre>{note.snippet}</pre>
            </details>
          )}
          {note.html && (
            <details>
              <summary>Marked HTML</summary>
              <pre>{note.html}</pre>
            </details>
          )}
          <section>
            <h3>Replies</h3>
            {note.replyList.length === 0 && <p className="muted">No replies yet.</p>}
            {note.replyList.map((r, i) => (
              <div key={i} className="reply">
                <div className="by">
                  {r.by} · {when(r.at)}
                </div>
                <div className="body">{r.text}</div>
                {r.addition && (
                  <div className="added">
                    <div className="by">Added mark{r.addition.page ? ` · ${r.addition.page}` : ""}{r.addition.device ? ` · ${r.addition.device}` : ""}</div>
                    {r.addition.screenshot && (
                      <a href={api.screenshot(id, r.addition.screenshot)} target="_blank" rel="noreferrer">
                        <img src={api.screenshot(id, r.addition.screenshot)} alt={`Screenshot added to ${id}`} />
                      </a>
                    )}
                    {r.addition.codeLocation && <pre>{r.addition.codeLocation}</pre>}
                  </div>
                )}
              </div>
            ))}
            <textarea placeholder={canReopen ? "Reply, or say why it's being reopened" : "Reply"} value={reply} onChange={(e) => setReply(e.target.value)} aria-label="Reply" />
            <div className="actions">
              <button type="button" className="primary" disabled={busy || !reply.trim()} onClick={() => void run(() => api.reply(id, reply), true)}>
                Reply
              </button>
              {canReopen && (
                <button type="button" disabled={busy || !reply.trim()} title="Sends it back to New with your reply." onClick={() => void run(() => api.reopen(id, reply), true)}>
                  Reopen
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </aside>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <Inbox />
  </StrictMode>,
);
