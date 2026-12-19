/**
 * The Live window's pieces (v1.1 step 5, decision 0036): a live record's row and its view, with its chat. What a
 * report says comes from an app user: it's only ever shown as text. Replies say who sees them,
 * and the reply box starts on Internal, so nothing reaches a user by accident.
 */
import { enterHint, enterSends } from "../../../core/client/enter-sends.ts";
import { showPicture } from "../../../core/client/lightbox.ts";
import type { AgentsData } from "../../agents/client.ts";
import type { LiveSummary, LiveView } from "../types.ts";
import { api } from "./api.ts";
import { button, el, statusClass } from "./dom.ts";

const settable = ["New", "In progress", "Ready to check", "Won't do", "Closed"] as const;
const kindLabel = (k: LiveSummary["kind"]) => (k === "bug" ? "Bug" : "Change");

export const when = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
};

/** A run's item as the panel names it: a note's ID, or "Report 12". */
export const itemName = (ref: string) => (ref.startsWith("live:") ? `Report ${ref.slice(5)}` : ref);

/** What the Live tab's search looks through. */
export const liveWords = (r: LiveSummary) => [r.id, r.title, r.status, r.user, r.page, kindLabel(r.kind)];

/** A report in the list: title and status, then its id, kind, user, page and replies. */
export function liveRow(r: LiveSummary): HTMLButtonElement {
  const row = el("button", "row");
  row.type = "button";
  row.dataset.id = r.id;
  const shown = r.needsYou ? "Needs you" : r.status;
  row.append(el("span", "id", r.id), el("span", statusClass(shown), shown), el("span", "title", r.title));
  const meta = [kindLabel(r.kind), r.user, r.page, r.replies ? `${r.replies} repl${r.replies === 1 ? "y" : "ies"}` : ""].filter(Boolean).join(" · ");
  row.append(el("span", "meta", meta));
  return row;
}

export type ReportOptions = {
  toast(text: string): void;
  agents(): AgentsData | undefined;
  /** The report changed here: show it as it is now, and load the list again. */
  changed(v: LiveView): void;
  /** Sessions were started: the panel shows them. */
  sent(d: AgentsData): void;
  /** Archived (Closed, Fixed to its user) or reopened (New) here. */
  moved(v: LiveView, how: "archive" | "reopen"): void;
  /** The reply box's text and choice, kept while the report redraws. */
  draft?: { text: string; visibility: "public" | "internal"; focused: boolean };
};

/** The default agent: the app's, else the PC's, else the first. */
export function defaultAgent(d: AgentsData | undefined): string | undefined {
  if (!d) return undefined;
  const appKey = Object.keys(d.defaults).find((k) => k !== "");
  return (appKey && d.defaults[appKey]) || d.defaults[""] || d.agents[0]?.name;
}

/** A report: what its user wrote and sent, then status and agent actions, then the chat and the reply box. */
export function renderReport(v: LiveView, o: ReportOptions): { element: HTMLElement; progress: HTMLElement; text: HTMLTextAreaElement } {
  const d = el("div", "detail live-report");
  d.append(el("h3", undefined, v.title));
  const line = el("div", "line");
  line.append(v.needsYou ? el("span", statusClass("Needs you"), "Needs you") : el("span", statusClass(v.status), v.status));
  line.append(el("span", "chip", kindLabel(v.kind)), el("span", undefined, `${v.user} sees: ${v.userStatus}`));
  d.append(line);
  const facts = [`Report ${v.id} from ${v.user}`, v.page && `Page ${v.page}`, v.device, v.appVersion && `version ${v.appVersion}`, when(v.createdAt)].filter(Boolean).join(" · ");
  d.append(el("div", "line", facts), el("div", "text", v.text));
  if (v.screenshot) {
    const img = el("img");
    img.src = v.screenshotUrl ?? api.liveScreenshot(v.id);
    img.alt = `Screenshot of report ${v.id}`;
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";
    img.addEventListener("click", () => showPicture(img.getRootNode() as ShadowRoot, img.src, img.alt));
    d.append(img);
  }
  if (v.mark?.selector) d.append(el("div", "line", `Marked: ${v.mark.selector}`));
  for (const e of v.errors) d.append(el("pre", undefined, e.where ? `${e.message}\n  at ${e.where}` : e.message));

  const error = el("div", "error");
  const fail = (err: unknown) => (error.textContent = (err as Error).message);
  const busy = (on: boolean) => {
    for (const b of d.querySelectorAll<HTMLButtonElement | HTMLSelectElement>("button, select")) b.disabled = on || (b.dataset.needsText === "1" && text.value.trim() === "");
  };
  const run = async (work: () => Promise<void>) => {
    error.textContent = "";
    busy(true);
    try {
      await work();
    } catch (err) {
      fail(err);
      busy(false);
    }
  };

  // Status, Send to the default agent and Copy prompt.
  const actions = el("div", "buttons start");
  const status = el("select", "status-menu");
  status.setAttribute("aria-label", "Status");
  for (const s of settable) {
    const opt = el("option", undefined, s);
    opt.value = s;
    status.append(opt);
  }
  status.value = v.status;
  status.addEventListener("change", () => void run(async () => o.changed(await api.liveStatus(v.id, status.value))));
  actions.append(status);
  // Archive and Reopen, as on a Dev note: Fixed and New to its user (decision 0036).
  const closed = v.status === "Closed" || v.status === "Won't do";
  actions.append(
    closed
      ? button("Reopen", "", () => void run(async () => o.moved(await api.liveReopen(v.id), "reopen")))
      : button("Archive", "", () => void run(async () => o.moved(await api.liveArchive(v.id), "archive"))),
  );
  const agent = defaultAgent(o.agents());
  if (agent) {
    actions.append(
      button(`Send to ${agent}`, "", () =>
        void run(async () => {
          const r = await api.liveSend([v.id], agent);
          o.toast(`Sent report ${v.id} to ${agent}. Its chat stays internal.`);
          o.sent(r.data);
          busy(false);
        }),
      ),
    );
  } else actions.append(el("span", "tool-hint", "Set up an agent on your PC to send reports to it: reviewist agents add."));
  actions.append(
    button("Copy prompt", "", () =>
      void run(async () => {
        await navigator.clipboard.writeText((await api.livePrompt([v.id], agent)).prompt);
        o.toast("Prompt copied.");
        busy(false);
      }),
    ),
  );
  d.append(actions);

  // The replies. An agent's chat is internal; the developer's replies say who sees them.
  const list = el("div", "replies");
  const agentName = v.replyList.find((r) => r.author === "agent")?.by;
  list.append(el("div", "chat-title", agentName ? `Chat with ${agentName} · internal, ${v.user} never sees it` : "Replies"));
  const lastAsks = v.needsYou ? v.replyList.map((r) => r.author).lastIndexOf("agent") : -1;
  v.replyList.forEach((r, i) => {
    const item = el("div", `reply${r.author === "agent" ? " agent" : r.author === "user" ? " user" : " mine"}${i === lastAsks ? " asks" : ""}`);
    const by = el("div", "by");
    by.append(el("span", "name", r.by));
    if (r.author !== "developer") by.append(el("span", "chip", r.author));
    by.append(el("span", r.visibility === "internal" ? "chip internal" : "chip", r.visibility), el("span", undefined, when(r.at)));
    item.append(by, el("div", "body", r.text));
    if (i === lastAsks) {
      const waits = el("div", "waits");
      waits.append(el("span", "amber-dot"), el("span", undefined, "Waiting for your OK"));
      item.append(waits);
    }
    list.append(item);
  });
  const progress = el("div", "progress");
  progress.setAttribute("role", "status");
  list.append(progress);
  d.append(list);

  // Internal (the developer and agents) or public (its user's inbox). Starts on Internal.
  let visibility: "public" | "internal" = o.draft?.visibility ?? "internal";
  const who = el("div", "who-sees");
  who.setAttribute("role", "radiogroup");
  who.setAttribute("aria-label", "Who sees the reply");
  const text = el("textarea", "reply-text");
  text.value = o.draft?.text ?? "";
  const send = button("", "primary", () =>
    void run(async () => {
      const words = text.value;
      const back = await api.liveReply(v.id, words, visibility);
      text.value = "";
      o.toast(visibility === "public" ? `Sent to ${v.user}.` : v.needsYou ? `Sent to ${agentName ?? "the agent"}.` : "Internal reply saved.");
      o.changed(back);
    }),
  );
  send.dataset.needsText = "1";
  const showChoice = () => {
    for (const b of who.querySelectorAll<HTMLButtonElement>("button")) {
      const on = b.dataset.v === visibility;
      b.classList.toggle("on", on);
      b.setAttribute("aria-checked", String(on));
    }
    text.placeholder = visibility === "public" ? `${v.user} sees this reply in their inbox` : v.needsYou ? `Internal: reply to ${agentName ?? "the agent"}, or OK its plan` : "Internal: only you and agents see it";
    text.setAttribute("aria-label", visibility === "public" ? `Reply to ${v.user}` : "Internal reply");
    send.textContent = visibility === "public" ? `Reply to ${v.user}` : "Reply";
    send.className = visibility === "public" || !v.needsYou ? "primary" : "";
  };
  for (const [value, label] of [["internal", "Internal"], ["public", `Reply to ${v.user}`]] as const) {
    const b = button(label, "seg", () => {
      visibility = value;
      showChoice();
    });
    b.dataset.v = value;
    b.setAttribute("role", "radio");
    who.append(b);
  }
  const buttons = el("div", "buttons");
  // An agent waits for an OK on its plan: one tap answers, internally.
  if (v.needsYou)
    buttons.append(
      button("OK, go ahead", "primary", () =>
        void run(async () => {
          const back = await api.liveReply(v.id, "OK, go ahead.", "internal");
          o.toast(`Sent to ${agentName ?? "the agent"}.`);
          o.changed(back);
        }),
      ),
    );
  buttons.append(send);
  text.addEventListener("input", () => busy(false));
  // Enter sends with the chosen visibility (a disabled Reply, with no text or while sending, does nothing).
  enterSends(text, () => send.click());
  showChoice();
  d.append(who, text, buttons, error);
  if (!matchMedia("(pointer: coarse)").matches) d.append(el("div", "keys", enterHint));
  busy(false);
  return { element: d, progress, text };
}

/** Says which reply choice and text the shown report's box holds. */
export function draftOf(root: ParentNode, focused: Element | null): ReportOptions["draft"] {
  const text = root.querySelector<HTMLTextAreaElement>(".live-report textarea.reply-text");
  if (!text) return undefined;
  const on = root.querySelector<HTMLButtonElement>(".live-report .who-sees button.on");
  return { text: text.value, visibility: on?.dataset.v === "public" ? "public" : "internal", focused: focused === text };
}
