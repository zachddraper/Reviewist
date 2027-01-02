/**
 * The line on the review page that says Claude is connected, with Disconnect (the Figma page
 * "Claude connector (v1.2)"). Only for apps that added the connector and name its route, and
 * only while this reviewer has a connection: otherwise the page looks as it would without it.
 */
import { useCallback, useEffect, useState } from "react";
import type { AppRequest } from "./context.ts";

type Connection = { connected: boolean; replyToUsers?: boolean };

export function ClaudeBar({ route, request }: { route: string; request: AppRequest }) {
  const [state, setState] = useState<"off" | "connected" | "ended">("off");
  const [replies, setReplies] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const ask = useCallback(
    async (init?: RequestInit) => {
      const res = await request(`${route.replace(/\/+$/, "")}/connection`, init);
      if (!res.ok) throw new Error(`The connector answered ${res.status}.`);
      return (await res.json()) as Connection;
    },
    [route, request],
  );

  // Claude is connected from elsewhere, so look again whenever the reviewer comes back to the page.
  useEffect(() => {
    let current = true;
    const look = async () => {
      try {
        const now = await ask();
        if (!current) return;
        setError("");
        setReplies(now.replyToUsers !== false);
        setState((was) => (now.connected ? "connected" : was === "ended" ? "ended" : "off"));
      } catch {
        // Not a reviewer, or the connector can't be reached. What was known still stands.
      }
    };
    void look();
    const again = () => document.visibilityState === "visible" && void look();
    document.addEventListener("visibilitychange", again);
    return () => {
      current = false;
      document.removeEventListener("visibilitychange", again);
    };
  }, [ask]);

  const disconnect = async () => {
    setBusy(true);
    setError("");
    try {
      await ask({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "disconnect" }) });
      setState("ended");
    } catch {
      setError("Claude is still connected. Try again.");
    } finally {
      setBusy(false);
    }
  };

  if (state === "off") return null;
  return (
    <div className="claude-bar">
      <span role="status">{state === "ended" ? "Claude is disconnected" : error || (replies ? "Claude can read and answer these" : "Claude can read these")}</span>
      {state === "connected" && <button type="button" aria-label="Disconnect Claude" disabled={busy} onClick={() => void disconnect()}>Disconnect</button>}
    </div>
  );
}
