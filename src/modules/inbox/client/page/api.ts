/** The inbox page's calls to the full inbox on this PC. */
import { requestHeader } from "../../paths.ts";
import type { InboxData, NoteView } from "../../types.ts";

async function call<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = { [requestHeader]: "1" };
  if (init.body !== undefined) headers["content-type"] = "application/json";
  let r: Response;
  try {
    r = await fetch(`/api/${path}`, {
      method: init.method ?? "GET",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      cache: "no-store",
    });
  } catch {
    throw new Error("Reviewist isn't running. Start reviewist dev or reviewist inbox.");
  }
  const body = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (!r.ok) throw new Error(body.error ?? `Reviewist answered ${r.status}.`);
  return body;
}

const at = (id: string) => `notes/${encodeURIComponent(id)}`;

export const api = {
  inbox: (closed: boolean) => call<InboxData>(`inbox${closed ? "?closed=1" : ""}`),
  get: (id: string) => call<NoteView>(at(id)),
  reply: (id: string, text: string) => call<NoteView>(`${at(id)}/reply`, { method: "POST", body: { text } }),
  reopen: (id: string, text: string) => call<NoteView>(`${at(id)}/reopen`, { method: "POST", body: { text } }),
  close: (id: string) => call<NoteView>(`${at(id)}/close`, { method: "POST" }),
  status: (id: string, status: string) => call<NoteView>(`${at(id)}/status`, { method: "POST", body: { status } }),
  clearArchive: (app: string, count: number) => call<{ deleted: number }>(`apps/${encodeURIComponent(app)}/clear-archive`, { method: "POST", body: { count } }),
  screenshot: (id: string, file?: string) => `/api/${at(id)}/screenshot${file ? `/${encodeURIComponent(file)}` : ""}`,
};
