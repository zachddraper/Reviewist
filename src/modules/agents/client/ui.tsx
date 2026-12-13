/**
 * The agents' parts of the full inbox page: Send to an agent (with its menu), Copy prompt,
 * the sessions with their state, and Set up an agent. Phone and desktop widths use the same
 * components. The page passes in how to reach the PC, so these hold no addresses of their own.
 */
import { useEffect, useRef, useState } from "react";
import { agentTypeLabels, runStateLabels } from "../types.ts";
import type { AgentInfo, AgentsData, AgentType, Check, RunInfo } from "../types.ts";

export type AgentActions = {
  prompt(notes: string[], agent?: string): Promise<{ prompt: string }>;
  send(notes: string[], agent?: string): Promise<{ data: AgentsData }>;
  stopRun(run: number): Promise<AgentsData>;
  openRun(run: number): Promise<{ opened: boolean; command: string; data: AgentsData }>;
  runLog(run: number): Promise<{ log: string }>;
  checks(app?: string): Promise<{ checks: Check[] }>;
  addAgent(agent: { name: string; type: string; command?: string; makeDefault: boolean }): Promise<AgentsData>;
};

type Shared = {
  data: AgentsData;
  actions: AgentActions;
  onData(d: AgentsData): void;
  onError(message: string): void;
};

/** The agent Send uses first for an app: its own default, then the PC's. */
const defaultFor = (data: AgentsData, app?: string) => data.agents.find((a) => a.name === ((app && data.defaults[app]) || data.defaults[""])) ?? data.agents[0];

export function ago(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (Number.isNaN(s)) return "";
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "Yesterday" : `${d} days ago`;
}

/** "Send to Claude" with a ▾ listing the other agents and Set up an agent; with none, Set up an agent. */
export function SendButton(props: Shared & { notes: string[]; app?: string; onSetUp(): void; disabled?: boolean }) {
  const { data, notes } = props;
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => (document.removeEventListener("mousedown", away), document.removeEventListener("keydown", esc));
  }, [open]);
  const first = defaultFor(data, props.app);
  if (!first)
    return (
      <button type="button" className="primary" onClick={props.onSetUp}>
        Set up an agent
      </button>
    );
  const count = notes.length > 1 ? `${notes.length} ` : "";
  async function send(agent: AgentInfo) {
    setOpen(false);
    setBusy(true);
    try {
      props.onData((await props.actions.send(notes, agent.name)).data);
    } catch (e) {
      props.onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="split" ref={box}>
      <button type="button" className="primary" disabled={busy || props.disabled || notes.length === 0} onClick={() => void send(first)}>
        {busy ? "Sending…" : `Send ${count}to ${first.name}`}
      </button>
      <button type="button" className="primary more" aria-label="Choose an agent" aria-haspopup="menu" aria-expanded={open} disabled={busy || props.disabled} onClick={() => setOpen(!open)}>
        ▾
      </button>
      {open && (
        <div className="menu" role="menu">
          {data.agents.map((a) => (
            <button key={a.name} type="button" role="menuitem" className={a === first ? "item on" : "item"} onClick={() => void send(a)}>
              <span>Send to {a.name}</span>
              <span className="muted">{a === first ? "Default" : agentTypeLabels[a.type]}</span>
            </button>
          ))}
          <hr />
          <button type="button" role="menuitem" className="item" onClick={() => (setOpen(false), props.onSetUp())}>
            <span>Set up an agent…</span>
          </button>
        </div>
      )}
    </div>
  );
}

/** Copies the prompt for a session already open; says Copied for a moment. */
export function CopyPromptButton(props: Pick<Shared, "actions" | "onError"> & { notes: string[]; agent?: string; disabled?: boolean }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      const { prompt } = await props.actions.prompt(props.notes, props.agent);
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (e) {
      props.onError((e as Error).message);
    }
  }
  return (
    <button type="button" disabled={props.disabled || props.notes.length === 0} onClick={() => void copy()}>
      {copied ? "Copied ✓" : "Copy prompt"}
    </button>
  );
}

const chipClass = (r: RunInfo) => `chip r-${r.state}`;

function RunActions(props: Shared & { run: RunInfo; onLog?(): void; logOpen?: boolean }) {
  const { run, actions } = props;
  const [busy, setBusy] = useState(false);
  async function act(work: () => Promise<AgentsData>) {
    setBusy(true);
    try {
      props.onData(await work());
    } catch (e) {
      props.onError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="actions">
      {run.canStop && (
        <button type="button" disabled={busy} onClick={() => void act(() => actions.stopRun(run.id))}>
          Stop
        </button>
      )}
      {run.canOpen && (
        <button
          type="button"
          disabled={busy}
          title={run.state === "waiting" ? "Stops it here and continues it in the Claude app." : "Continues it in the Claude app."}
          onClick={() =>
            void act(async () => {
              const r = await actions.openRun(run.id);
              if (!r.opened) props.onError(`Run this in a terminal to open it in Claude: ${r.command}`);
              return r.data;
            })
          }
        >
          Open in Claude
        </button>
      )}
      {props.onLog && (
        <button type="button" onClick={props.onLog}>
          {props.logOpen ? "Hide log" : "Show log"}
        </button>
      )}
    </div>
  );
}

function Log(props: Pick<Shared, "actions"> & { run: RunInfo }) {
  const [log, setLog] = useState("Loading…");
  const { run, actions } = props;
  useEffect(() => {
    let live = true;
    const load = () => actions.runLog(run.id).then((r) => live && setLog(r.log || "Nothing yet."), (e: Error) => live && setLog(e.message));
    void load();
    const timer = run.state === "working" || run.state === "waiting" ? setInterval(load, 4000) : undefined;
    return () => {
      live = false;
      if (timer) clearInterval(timer);
    };
  }, [run.id, run.state, actions]);
  return <pre className="log">{log}</pre>;
}

/** One session, as a card in a note's detail. */
export function RunCard(props: Shared & { run: RunInfo }) {
  const { run } = props;
  const [logOpen, setLogOpen] = useState(false);
  return (
    <div className="session">
      <div className="session-head">
        <strong>{run.agent}</strong>
        <span className={chipClass(run)}>{runStateLabels[run.state]}</span>
        <span className="muted">
          started {ago(run.startedAt)} · {run.notes.join(", ")}
        </span>
      </div>
      {run.detail && <div className="activity">{run.detail}</div>}
      <RunActions {...props} onLog={() => setLogOpen(!logOpen)} logOpen={logOpen} />
      {logOpen && <Log actions={props.actions} run={run} />}
    </div>
  );
}

/** The Agents tab: every session, newest first. */
export function RunsTable(props: Shared & { runs: RunInfo[]; onOpenNote(id: string): void }) {
  const [log, setLog] = useState<number | undefined>();
  if (props.runs.length === 0) return <p className="empty">No sessions yet. Open a note and press Send.</p>;
  return (
    <table className="runs">
      <thead>
        <tr>
          <th>Notes</th>
          <th>Agent</th>
          <th>State</th>
          <th>Started</th>
          <th>Last activity</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {props.runs.map((r) => (
          <tr key={r.id} className="static">
            <td className="id">
              {r.notes.map((n, i) => (
                <span key={n}>
                  {i > 0 && ", "}
                  <a href={`#${n}`} onClick={(e) => (e.preventDefault(), props.onOpenNote(n))}>
                    {n}
                  </a>
                </span>
              ))}
            </td>
            <td>{r.agent}</td>
            <td>
              <span className={chipClass(r)}>{runStateLabels[r.state]}</span>
            </td>
            <td className="muted">{ago(r.startedAt)}</td>
            <td className="activity">
              {r.detail}
              {log === r.id && <Log actions={props.actions} run={r} />}
            </td>
            <td>
              <RunActions {...props} run={r} onLog={() => setLog(log === r.id ? undefined : r.id)} logOpen={log === r.id} />
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Set up an agent: name, type, the command for a custom one, and Claude Code's checks. */
export function SetupDialog(props: Pick<Shared, "actions" | "onData"> & { app?: string; first: boolean; onClose(): void }) {
  const [name, setName] = useState("Claude");
  const [type, setType] = useState<AgentType>("claude-code");
  const [command, setCommand] = useState("");
  const [makeDefault, setMakeDefault] = useState(props.first);
  const [checks, setChecks] = useState<Check[] | undefined>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const nameTouched = useRef(false);
  useEffect(() => {
    if (type !== "claude-code") return;
    let live = true;
    setChecks(undefined);
    props.actions.checks(props.app).then((r) => live && setChecks(r.checks), (e: Error) => live && setChecks([{ ok: undefined, text: e.message }]));
    return () => void (live = false);
  }, [type, props.app, props.actions]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && props.onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [props]);
  function pick(t: AgentType) {
    setType(t);
    if (!nameTouched.current) setName(t === "claude-code" ? "Claude" : "");
  }
  async function add() {
    setBusy(true);
    setError("");
    try {
      props.onData(await props.actions.addAgent({ name, type, command: type === "custom" ? command : undefined, makeDefault }));
      props.onClose();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="backdrop" onMouseDown={(e) => e.target === e.currentTarget && props.onClose()}>
      <div className="dialog" role="dialog" aria-modal="true" aria-label="Set up an agent">
        <div className="detail-head">
          <strong>Set up an agent</strong>
          <button type="button" className="icon" aria-label="Close" onClick={props.onClose}>
            ×
          </button>
        </div>
        <form
          className="dialog-body"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <label className="field">
            <span>Name</span>
            <input value={name} maxLength={40} onChange={(e) => ((nameTouched.current = true), setName(e.target.value))} autoFocus />
            <small className="muted">The button says "Send to {name.trim() || "…"}".</small>
          </label>
          <div className="field">
            <span>Type</span>
            <div className="tabs seg" role="radiogroup" aria-label="Type">
              {(["claude-code", "custom"] as const).map((t) => (
                <button key={t} type="button" role="radio" aria-checked={type === t} className={type === t ? "tab on" : "tab"} onClick={() => pick(t)}>
                  {agentTypeLabels[t]}
                </button>
              ))}
            </div>
          </div>
          {type === "custom" ? (
            <label className="field">
              <span>Command</span>
              <input className="mono" value={command} placeholder="codex exec -" maxLength={1000} onChange={(e) => setCommand(e.target.value)} />
              <small className="muted">Runs in the note's own worktree, with the prompt on its input. The prompt's file is also in REVIEWIST_PROMPT_FILE.</small>
            </label>
          ) : (
            <div className="field">
              <span>Checks</span>
              {!checks && <small className="muted">Checking…</small>}
              <ul className="checks">
                {checks?.map((c) => (
                  <li key={c.text} className={c.ok === true ? "ok" : c.ok === false ? "bad" : "unknown"}>
                    <b>{c.ok === true ? "✓" : c.ok === false ? "!" : "?"}</b>
                    <span>
                      {c.text}
                      {c.ok !== true && c.fix ? `. ${c.fix}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <label className="check-row">
            <input type="checkbox" checked={makeDefault} onChange={(e) => setMakeDefault(e.target.checked)} />
            Default for every app
          </label>
          {error && <div className="error">{error}</div>}
          <div className="actions">
            <button type="submit" className="primary" disabled={busy || !name.trim() || (type === "custom" && !command.trim())}>
              Add agent
            </button>
            <button type="button" onClick={props.onClose}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
