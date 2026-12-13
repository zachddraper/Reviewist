import { execFileSync } from "node:child_process";
import path from "node:path";

function git(cwd: string, args: string[]): string | undefined {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return undefined;
  }
}

/**
 * The main checkout of the repository `dir` is in, even when `dir` is in a worktree.
 * Without git, or outside a repository, returns `dir` itself.
 */
export function mainCheckout(dir: string): string {
  const abs = path.resolve(dir);
  const common = git(abs, ["rev-parse", "--path-format=absolute", "--git-common-dir"]);
  if (!common) return abs;
  // In a normal repository the common dir is <checkout>/.git.
  // git prints forward slashes, also on Windows; path.resolve gives the system's own form.
  if (path.basename(common) === ".git") return path.resolve(path.dirname(common));
  // A bare repository has no main checkout; use the top of this worktree.
  return path.resolve(git(abs, ["rev-parse", "--show-toplevel"]) ?? abs);
}
