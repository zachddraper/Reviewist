/**
 * The actions on a note in the app's notes panel (decisions 0017 and 0018): status, Send to an
 * agent and Copy prompt, the note's agent sessions with Stop and Open in Claude, and a GitHub
 * issue from the note with its title and text to edit. Plain DOM, like the rest of the panel.
 */
import type { AgentsData, RunInfo } from "../../agents/client.ts";
import type { NoteView } from "../types.ts";
import { api } from "./api.ts";
import { button, el } from "./dom.ts";

const settable = ["New", "In progress", "Ready to check", "Won't do"] as const;
export const runLabels: Record<RunInfo["state"], string> = { queued: "Queued", working: "Working", waiting: "Waiting for you", asking: "Needs you", finished: "Finished", failed: "Failed", stopped: "Stopped" };

export type ToolsOptions = {
  toast(text: string): void;
  /** The note changed here: show it as it is now. */
  changed(n: NoteView): void;
};

/** The status menu, for an open note. */
export function statusMenu(n: NoteView, o: ToolsOptions, run: (work: () => Promise<void>) => void): HTMLSelectElement {
  const s = el("select", "status-menu");
  s.setAttribute("aria-label", "Status");
  for (const v of settable) {
    const opt = el("option", undefined, v);
    opt.value = v;
    s.append(opt);
  }
  s.value = (settable as readonly string[]).includes(n.status) ? n.status : "New";
  s.addEventListener("change", () => run(async () => o.changed(await api.status(n.id, s.value))));
  return s;
}

/** Send to an agent, Copy prompt, the note's sessions and its GitHub issue. Filled in as the agents load. */
export function noteTools(n: NoteView, o: ToolsOptions): HTMLElement {
  const box = el("div", "tools");
  const error = el("div", "error");
  const agentsRow = el("div", "buttons start");
  const sessions = el("div", "sessions");
  const issue = el("div", "issue");
  box.append(agentsRow, sessions, issue, error);
  const fail = (err: unknown) => (error.textContent = (err as Error).message);

  const showAgents = (d: AgentsData) => {
    agentsRow.replaceChildren();
    const def = d.defaults[n.app] ?? d.defaults[""] ?? d.agents[0]?.name;
    if (d.agents.length === 0) {
      agentsRow.append(el("span", "tool-hint", "Set up an agent on your PC to send notes to it: reviewist agents add."));
    } else {
      let chosen = def;
      const send = button(`Send to ${chosen}`, "primary", async () => {
        error.textContent = "";
        send.disabled = true;
        try {
          const r = await api.send([n.id], chosen);
          o.toast(`Sent ${n.id} to ${chosen}.`);
          showSessions(r.data);
        } catch (err) {
          fail(err);
        }
        send.disabled = false;
      });
      agentsRow.append(send);
      if (d.agents.length > 1) {
        const pick = el("select", "agent-menu");
        pick.setAttribute("aria-label", "Agent");
        for (const a of d.agents) {
          const opt = el("option", undefined, a.name);
          opt.value = a.name;
          pick.append(opt);
        }
        pick.value = chosen ?? "";
        pick.addEventListener("change", () => {
          chosen = pick.value;
          send.textContent = `Send to ${chosen}`;
        });
        agentsRow.append(pick);
      }
    }
    agentsRow.append(
      button("Copy prompt", "", async () => {
        error.textContent = "";
        try {
          const { prompt } = await api.prompt([n.id]);
          await navigator.clipboard.writeText(prompt);
          o.toast("Prompt copied.");
        } catch (err) {
          fail(err);
        }
      }),
    );
    showSessions(d);
  };

  let follow: ReturnType<typeof setInterval> | undefined;
  const showSessions = (d: AgentsData) => {
    sessions.replaceChildren();
    const mine = d.runs.filter((r) => r.notes.includes(n.id));
    // Follow a running session until it stops, while the note stays open.
    const running = mine.some((r) => r.state === "working" || r.state === "waiting");
    if (running && !follow) {
      follow = setInterval(() => {
        if (!box.isConnected) return void (clearInterval(follow), (follow = undefined));
        void api.agents().then(showSessions, () => undefined);
      }, 4000);
    } else if (!running && follow) {
      clearInterval(follow);
      follow = undefined;
    }
    for (const r of mine) {
      const line = el("div", "session");
      line.append(el("span", `run-state r-${r.state}`, runLabels[r.state]), el("span", "who", `${r.agent}${r.detail ? ` · ${r.detail}` : ""}`));
      if (r.canStop) line.append(button("Stop", "link", () => void api.stopRun(r.id).then(showSessions, fail)));
      if (r.canOpen) line.append(button("Open in Claude", "link", () => void api.openRun(r.id).then((x) => (o.toast(x.opened ? "Opened on the PC." : `Run on the PC: ${x.command}`), showSessions(x.data)), fail)));
      sessions.append(line);
    }
  };

  const showIssue = () => {
    issue.replaceChildren();
    if (n.issue) {
      const a = el("a", "link", "GitHub issue");
      a.href = n.issue;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      issue.append(a);
      return;
    }
    const row = el("div", "buttons start");
    row.append(button("Create GitHub issue", "", () => void openIssue()));
    issue.append(row);
  };

  async function openIssue() {
    error.textContent = "";
    let p;
    try {
      p = await api.issuePreview(n.id);
    } catch (err) {
      return fail(err);
    }
    const form = el("form", "issue-form");
    form.append(el("div", "tool-hint", p.repo ? `New GitHub issue · ${p.repo}` : "New GitHub issue"));
    if (p.problem) {
      form.append(el("div", "error", p.problem));
      const back = el("div", "buttons start");
      back.append(button("Cancel", "", showIssue));
      form.append(back);
      return void issue.replaceChildren(form);
    }
    const title = el("input");
    title.value = p.title;
    title.setAttribute("aria-label", "Issue title");
    const body = el("textarea", "issue-body");
    body.value = p.body;
    body.setAttribute("aria-label", "Issue text");
    const create = el("button", "primary", "Create issue");
    create.type = "submit";
    const row = el("div", "buttons start");
    row.append(create, button("Cancel", "", showIssue));
    form.append(title, body, row);
    form.append(el("div", "tool-hint", p.gh === "ready" ? "Posts with GitHub's command-line tool on the PC." : "Opens GitHub's filled-in page, since GitHub's command-line tool isn't set up on the PC."));
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      create.disabled = true;
      error.textContent = "";
      try {
        const r = await api.createIssue(n.id, title.value, body.value);
        if (r.open) window.open(r.open, "_blank", "noopener");
        if (r.url) {
          o.toast("Issue created.");
          o.changed(await api.get(n.id));
          return;
        }
        showIssue();
      } catch (err) {
        fail(err);
        create.disabled = false;
      }
    });
    issue.replaceChildren(form);
    title.focus();
  }

  if (!n.archived) {
    agentsRow.append(el("span", "tool-hint", "Loading agents…"));
    void api.agents().then(showAgents, (err) => (agentsRow.replaceChildren(), fail(err)));
  }
  showIssue();
  return box;
}
