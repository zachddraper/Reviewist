/**
 * What Reviewist's button shows about notes: the open notes made since the dev server last
 * started, and a dot when one of this app's open notes changes, such as an agent marking it
 * Ready to check. The dot clears once the notes list has been opened.
 */
import type { BadgeData } from "../types.ts";

/** `needsYou`: open notes where an agent waits for an answer; shown in amber, over a change (v1.1 step 4). */
export type BadgeState = { session: number; changed: boolean; needsYou: number; workspace: BadgeData["workspace"] };

const sign = (n: BadgeData["notes"][number]) => `${n.status}|${n.replies}`;

/**
 * Remembers, per app in this browser, each open note's status and reply count as last seen.
 * A note not seen before is taken as it is: only a later change raises the dot.
 */
export function badgeTracker(app: string) {
  const key = `reviewist.seen.${app}`;
  const load = (): Record<string, string> => {
    try {
      const v: unknown = JSON.parse(localStorage.getItem(key) ?? "{}");
      return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, string>) : {};
    } catch {
      return {};
    }
  };
  const save = (seen: Record<string, string>) => {
    try {
      localStorage.setItem(key, JSON.stringify(seen));
    } catch {
      // No storage: the dot clears when the notes list is open.
    }
  };
  return {
    /** Takes the server's answer. While the notes list is open, everything counts as seen. */
    update(data: BadgeData, listOpen: boolean): BadgeState {
      const before = load();
      const seen: Record<string, string> = {};
      let changed = false;
      for (const n of data.notes) {
        const was = before[n.id];
        if (was === undefined || listOpen) seen[n.id] = sign(n);
        else {
          seen[n.id] = was;
          if (was !== sign(n)) changed = true;
        }
      }
      save(seen);
      return { session: data.session, changed, needsYou: data.needsYou ?? 0, workspace: data.workspace === "live" ? "live" : "dev" };
    },
  };
}
