/** The page's calls to this app's notes, through the gateway on the app's own address. */
import { appApi, requestHeader } from "../paths.ts";
import type { BadgeData, NoteSummary, NoteView } from "../types.ts";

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
  get: (id: string) => call<NoteView>(at(id)),
  reply: (id: string, text: string) => call<NoteView>(`${at(id)}/reply`, { method: "POST", body: { text } }),
  reopen: (id: string, text: string) => call<NoteView>(`${at(id)}/reopen`, { method: "POST", body: { text } }),
  close: (id: string) => call<{ id: string }>(`${at(id)}/close`, { method: "POST" }),
  screenshot: (id: string, file?: string) => `${appApi}${at(id)}/screenshot${file ? `/${encodeURIComponent(file)}` : ""}`,
};
