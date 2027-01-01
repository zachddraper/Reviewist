import type { AccessStore } from "reviewist/feedback/connector";

// Where Claude's sign-ins are kept. This example keeps them in memory until the dev server stops,
// so Claude then has to be allowed again. A real app uses a small table; the SQL is in
// docs/reviewing-reports.md. Kept on globalThis so a live reload doesn't empty it.
const rows: Map<string, string> = ((globalThis as { exampleAccess?: Map<string, string> }).exampleAccess ??= new Map());

export const access: AccessStore = {
  async save(key, value) {
    rows.set(key, value);
  },
  async read(key) {
    return rows.get(key);
  },
  async take(key) {
    const value = rows.get(key);
    rows.delete(key);
    return value;
  },
};
