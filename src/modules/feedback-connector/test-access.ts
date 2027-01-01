/** An access store in memory, for tests and trying the connector. */
import type { AccessStore } from "./access.ts";

export function memoryAccess(): AccessStore & { rows: Map<string, { value: string; expires: Date }> } {
  const rows = new Map<string, { value: string; expires: Date }>();
  return {
    rows,
    async save(key, value, expires) {
      rows.set(key, { value, expires });
    },
    async read(key) {
      return rows.get(key)?.value;
    },
    async take(key) {
      const row = rows.get(key);
      rows.delete(key);
      return row?.value;
    },
  };
}
