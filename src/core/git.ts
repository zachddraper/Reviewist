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

export type CommitInfo = {
  /** Short hash of the checked-out commit. */
  commit: string;
  /** Whether tracked files had changes that weren't committed. */
  uncommitted: boolean;
};

/** The commit `dir` is on, and whether it has uncommitted changes. Undefined without git. */
export function commitInfo(dir: string): CommitInfo | undefined {
  const commit = git(dir, ["rev-parse", "--short", "HEAD"]);
  if (!commit) return undefined;
  const status = git(dir, ["status", "--porcelain", "--untracked-files=no"]);
  return { commit, uncommitted: (status ?? "") !== "" };
}

/**
 * Whether `file`, relative to `dir`, differs now from how it was at `commit`, uncommitted
 * changes included. Undefined without git, or when the commit isn't known here.
 */
export function changedSince(dir: string, commit: string, file: string): boolean | undefined {
  if (!/^[0-9a-f]{4,64}$/i.test(commit) || file.startsWith("-")) return undefined;
  if (git(dir, ["cat-file", "-e", `${commit}^{commit}`]) === undefined) return undefined;
  try {
    execFileSync("git", ["diff", "--quiet", commit, "--", file], { cwd: dir, stdio: "ignore" });
    return false;
  } catch (err) {
    return (err as { status?: number }).status === 1 ? true : undefined;
  }
}

/**
 * Adds a worktree of the repository at `dir` in `folder`, on a new branch `branch` from the
 * checked-out commit. Throws with git's own message when it can't.
 */
export function addWorktree(dir: string, folder: string, branch: string): void {
  if (branch.startsWith("-") || folder.startsWith("-")) throw new Error("Not a branch or folder git can use.");
  try {
    execFileSync("git", ["worktree", "add", "-b", branch, folder, "HEAD"], { cwd: dir, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (err) {
    const message = String((err as { stderr?: string }).stderr ?? "").trim() || (err as Error).message;
    throw new Error(`git couldn't make a worktree: ${message}`, { cause: err });
  }
}

/** Whether `dir` is inside a git repository. */
export function isRepository(dir: string): boolean {
  return git(dir, ["rev-parse", "--is-inside-work-tree"]) === "true";
}

/** The address of a remote of the repository `dir` is in, such as origin, or undefined. */
export function remoteUrl(dir: string, name = "origin"): string | undefined {
  return git(dir, ["remote", "get-url", name]) || undefined;
}
