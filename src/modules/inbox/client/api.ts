/** The page's calls to this app's notes, through the gateway on the app's own address. */
import { appApi, requestHeader } from "../paths.ts";
import type { AgentsData } from "../../agents/client.ts";
import type { IssuePreview } from "../../github-issues/client.ts";
import type { UpdateState } from "../../updates/client.ts";
import type { BadgeData, LiveList, LiveView, NoteSummary, NoteView } from "../types.ts";

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { [requestHeader]: "1" };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  let r: Response;
  try {
    r = await fetch(appApi + path, {
      method: init.method ?? "GET",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });
  } catch {
    throw new Error("Reviewist can't be reached.");
  }
  const body = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(body.error ?? `Reviewist answered ${r.status}.`);
  return body;
}

const at = (id: string) => `notes/${encodeURIComponent(id)}`;

export const api = {
  list: () => call<NoteSummary[]>("notes"),
  archived: () => call<NoteSummary[]>("archived"),
  badge: () => call<BadgeData>("badge"),
  /** Remembers the panel's window for this app (decision 0036). */
  setWindow: (window: "dev" | "live") => call<{ window: string }>("window", { method: "POST", body: { window } }),
  get: (id: string) => call<NoteView>(at(id)),
  reply: (id: string, text: string) => call<NoteView>(`${at(id)}/reply`, { method: "POST", body: { text } }),
  reopen: (id: string, text: string) => call<NoteView>(`${at(id)}/reopen`, { method: "POST", body: { text } }),
  close: (id: string) => call<{ id: string }>(`${at(id)}/close`, { method: "POST" }),
  status: (id: string, status: string) => call<NoteView>(`${at(id)}/status`, { method: "POST", body: { status } }),
  // The full inbox's other actions, for this app's notes (decision 0017).
  agents: () => call<AgentsData>("agents"),
  send: (notes: string[], agent?: string) => call<{ runs: number[]; data: AgentsData }>("agents/send", { method: "POST", body: { notes, agent } }),
  prompt: (notes: string[], agent?: string) => call<{ prompt: string }>("agents/prompt", { method: "POST", body: { notes, agent } }),
  stopRun: (run: number) => call<AgentsData>(`agents/runs/${run}/stop`, { method: "POST" }),
  openRun: (run: number) => call<{ opened: boolean; command: string; data: AgentsData }>(`agents/runs/${run}/open`, { method: "POST" }),
  issuePreview: (id: string) => call<IssuePreview>(`issues/${encodeURIComponent(id)}`),
  createIssue: (id: string, title: string, body: string) =>
    call<{ url?: string; open?: string }>(`issues/${encodeURIComponent(id)}`, { method: "POST", body: { title, body } }),
  /** A release on offer, read only: installing it is `reviewist update --install` on the PC (decision 0018). */
  updates: () => call<Pick<UpdateState, "current" | "install" | "available">>("updates"),
  // The live app's reports (v1.1 step 5).
  live: (fresh = false) => call<LiveList>(`live${fresh ? "?fresh" : ""}`),
  liveGet: (id: string) => call<LiveView>(`live/${encodeURIComponent(id)}`),
  liveReply: (id: string, text: string, visibility: "public" | "internal") => call<LiveView>(`live/${encodeURIComponent(id)}/reply`, { method: "POST", body: { text, visibility } }),
  liveStatus: (id: string, status: string) => call<LiveView>(`live/${encodeURIComponent(id)}/status`, { method: "POST", body: { status } }),
  liveSend: (reports: string[], agent?: string) => call<{ runs: number[]; data: AgentsData }>("live/send", { method: "POST", body: { reports, agent } }),
  livePrompt: (reports: string[], agent?: string) => call<{ prompt: string }>("live/prompt", { method: "POST", body: { reports, agent } }),
  // Dev and Live windows (decision 0036): a note marked in Live, and Archive / Reopen on a live record.
  liveNew: (note: { clientId: string; text: string; tags: string[]; capture: unknown }) => call<{ id: string }>("live/new", { method: "POST", body: note }),
  liveArchive: (id: string) => call<LiveView>(`live/${encodeURIComponent(id)}/archive`, { method: "POST" }),
  liveReopen: (id: string) => call<LiveView>(`live/${encodeURIComponent(id)}/reopen`, { method: "POST" }),
  liveScreenshot: (id: string) => `${appApi}live/${encodeURIComponent(id)}/screenshot`,
  screenshot: (id: string, file?: string) => `${appApi}${at(id)}/screenshot${file ? `/${encodeURIComponent(file)}` : ""}`,
};
