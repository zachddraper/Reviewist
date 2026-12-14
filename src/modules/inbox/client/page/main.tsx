/**
 * The full inbox on the PC: every connected app's notes, with sorting and filtering by app,
 * version, status and tag, and everything a note can have done to it. Hand edits to NOTE.md
 * files show up on the next refresh, every few seconds.
 */
import { StrictMode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { type AgentActions, type AgentsData, CopyPromptButton, RunCard, RunsTable, SendButton, SetupDialog } from "../../../agents/client.ts";
import { IssueButton, type IssueActions, IssueDialog } from "../../../github-issues/client.ts";
import { type UpdateActions, UpdateNotice } from "../../../updates/client.ts";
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

const agentActions: AgentActions = api;
const issueActions: IssueActions = { preview: api.issuePreview, create: api.createIssue, screenshot: (id) => api.screenshot(id) };
const updateActions: UpdateActions = { state: api.updates, install: api.installUpdate, skip: api.skipUpdate, dismiss: api.dismissUpdate };
const noAgents: AgentsData = { agents: [], defaults: {}, runs: [] };
type Tab = "open" | "archived" | "agents";

function Inbox() {
  const [data, setData] = useState<InboxData>({ apps: [], notes: [] });
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [tab, setTab] = useState<Tab>("open");
  const closed = tab === "archived";
  const [agents, setAgents] = useState<AgentsData>(noAgents);
  const [chosen, setChosen] = useState<string[]>([]);
  const [setUp, setSetUp] = useState<{ app?: string } | undefined>();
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
    api.agents().then((d) => live && setAgents(d), () => undefined);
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

  // Chosen notes stay chosen only while they're shown and open.
  const shownIds = new Set(closed ? [] : shown.map((n) => n.id));
  const chosenShown = chosen.filter((id) => shownIds.has(id));
  const toggle = (id: string) => setChosen(chosenShown.includes(id) ? chosenShown.filter((c) => c !== id) : [...chosenShown, id]);
  const allChosen = shown.length > 0 && shown.every((n) => chosenShown.includes(n.id));
  const chosenApps = new Set(chosenShown.map((id) => id.split("-")[0]));
  const shared = { data: agents, actions: agentActions, onData: setAgents, onError: setError };
  const working = agents.runs.filter((r) => r.state === "working" || r.state === "waiting").length;

  const set = (k: keyof Filters) => (e: { target: { value: string } }) => setFilters({ ...filters, [k]: e.target.value });
  const header = (key: SortKey, label: string, className?: string) => (
    <th className={className} aria-sort={sort.key === key ? (sort.desc ? "descending" : "ascending") : "none"}>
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
          {([["open", "Open"], ["archived", "Archived"], ["agents", "Agents"]] as const).map(([value, label]) => (
            <button key={label} type="button" role="tab" aria-selected={tab === value} className={tab === value ? "tab on" : "tab"} onClick={() => (setTab(value), setSelected(undefined))}>
              {label}
              {loaded && (
                <span className="count">
                  {value === "archived" ? data.apps.reduce((sum, app) => sum + app.archived, 0) : value === "open" ? data.notes.filter((n) => !n.archived).length : working}
                </span>
              )}
            </button>
          ))}
        </div>
      </header>
      <UpdateNotice actions={updateActions} />
      {tab !== "agents" && (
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
        {!closed && chosenShown.length > 0 && (
          <div className="chosen">
            <strong>{chosenShown.length} chosen</strong>
            <SendButton
              {...shared}
              notes={chosenShown}
              app={chosenApps.size === 1 ? [...chosenApps][0] : undefined}
              disabled={chosenApps.size !== 1}
              onSetUp={() => setSetUp({ app: chosenApps.size === 1 ? [...chosenApps][0] : undefined })}
            />
            <CopyPromptButton actions={agentActions} onError={setError} notes={chosenShown} disabled={chosenApps.size !== 1} />
            <button type="button" className="plain" onClick={() => setChosen([])}>
              Clear
            </button>
            {chosenApps.size > 1 && <span className="muted">Choose notes from one app.</span>}
          </div>
        )}
      </div>
      )}
      {error && <div className="error banner">{error}</div>}
      <main className={selected ? "with-detail" : ""}>
        <div className="table-wrap">
          {tab === "agents" ? (
            <RunsTable {...shared} runs={agents.runs} onOpenNote={(id) => (setTab("open"), setSelected(id))} />
          ) : loaded && data.apps.length === 0 ? (
            <p className="empty">No apps are connected yet. Run reviewist connect in a project.</p>
          ) : loaded && shown.length === 0 ? (
            <p className="empty">No notes match.</p>
          ) : (
            <table>
              <thead>
                <tr>
                  {!closed && (
                    <th className="pick">
                      <input type="checkbox" aria-label="Choose every note shown" checked={allChosen} onChange={() => setChosen(allChosen ? [] : shown.map((n) => n.id))} />
                    </th>
                  )}
                  {header("id", "ID")}
                  {header("title", "Note")}
                  {header("app", "App", "wide-only")}
                  {header("version", "Version", "wide-only")}
                  {header("status", "Status")}
                  {header("tags", "Tags", "wide-only")}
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
                    {!closed && (
                      <td className="pick" onClick={(e) => e.stopPropagation()}>
                        <input type="checkbox" aria-label={`Choose ${n.id}`} checked={chosenShown.includes(n.id)} disabled={!!n.problem} onChange={() => toggle(n.id)} />
                      </td>
                    )}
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
                    <td className="wide-only">{n.app}</td>
                    <td className="wide-only">{n.appVersion ?? ""}</td>
                    <td>{!n.problem && <span className={chipClass(n.status)}>{n.status}</span>}</td>
                    <td className="wide-only">{n.tags.join(", ")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
        {selected && (
          <Detail
            key={selected}
            id={selected}
            app={appByAbbr.get(selected.split("-")[0] ?? "")}
            tick={tick}
            onChange={refresh}
            onClose={() => setSelected(undefined)}
            agents={shared}
            onSetUp={(app) => setSetUp({ app })}
          />
        )}
      </main>
      {setUp && <SetupDialog actions={agentActions} onData={setAgents} app={setUp.app} first={agents.agents.length === 0} onClose={() => setSetUp(undefined)} />}
    </div>
  );
}

type Shared = { data: AgentsData; actions: AgentActions; onData(d: AgentsData): void; onError(message: string): void };

function Detail(props: { id: string; app?: InboxApp; tick: number; onChange(): void; onClose(): void; agents: Shared; onSetUp(app?: string): void }) {
  const { id, app } = props;
  const [note, setNote] = useState<NoteView | undefined>();
  const [error, setError] = useState("");
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);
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

  const runs = props.agents.data.runs.filter((r) => r.notes.includes(id));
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
          {!note.archived && !note.problem && (
            <div className="actions">
              <SendButton {...props.agents} onError={setError} notes={[id]} app={app?.abbreviation} onSetUp={() => props.onSetUp(app?.abbreviation)} />
              <CopyPromptButton actions={props.agents.actions} onError={setError} notes={[id]} />
            </div>
          )}
          {!note.problem && (
            <div className="actions">
              <IssueButton issue={note.issue} disabled={busy} onCreate={() => setIssueOpen(true)} />
            </div>
          )}
          {issueOpen && (
            <IssueDialog
              note={id}
              actions={issueActions}
              onClose={() => setIssueOpen(false)}
              onDone={(url) => {
                setIssueOpen(false);
                if (url) void run(() => api.get(id));
              }}
            />
          )}
          {runs.length > 0 && (
            <section>
              <h3>Agent sessions</h3>
              <div className="sessions">
                {runs.map((r) => (
                  <RunCard key={r.id} {...props.agents} onError={setError} run={r} />
                ))}
              </div>
            </section>
          )}
          {note.screenshot && (
            <a href={api.screenshot(id)} target="_blank" rel="noreferrer">
              <img src={api.screenshot(id)} alt={`Screenshot of ${id}`} />
            </a>
          )}
          {note.error && (
            <section>
              <h3>Error</h3>
              <pre>{note.error}</pre>
            </section>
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
