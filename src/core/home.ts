import os from "node:os";
import path from "node:path";

/**
 * The folder where Reviewist keeps its own data on this PC (the database).
 * `REVIEWIST_HOME` overrides it, which tests use to stay apart from real data.
 */
export function reviewistHome(): string {
  const fromEnv = process.env.REVIEWIST_HOME;
  if (fromEnv && fromEnv.trim() !== "") return path.resolve(fromEnv);
  return path.join(os.homedir(), ".reviewist");
}
