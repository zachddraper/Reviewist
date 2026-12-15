/**
 * GitHub's command-line tool on this PC, which posts issues as the person signed in to it.
 * Reviewist never stores a GitHub key.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { findExecutable, runProgram } from "../../core/process.ts";
import { agentLabel, ensureAgentLabel } from "./agent-workflow.ts";

export type GhState = "ready" | "missing" | "signed-out";

/** The tool, or the program named by REVIEWIST_GH (for tests; a .mjs file runs with Node). */
export function gh(): { file: string; pre: string[] } | undefined {
  const own = process.env.REVIEWIST_GH;
  if (own) return /\.m?js$/.test(own) ? { file: process.execPath, pre: [own] } : { file: own, pre: [] };
  const found = findExecutable("gh");
  return found ? { file: found, pre: [] } : undefined;
}

/** Whether `gh` is installed and signed in to github.com. */
export async function ghState(): Promise<GhState> {
  const g = gh();
  if (!g) return "missing";
  const r = await runProgram(g.file, [...g.pre, "auth", "status", "--hostname", "github.com"], { timeoutMs: 15_000 });
  if (r.code === -1 && /ENOENT/.test(r.stderr)) return "missing";
  return r.code === 0 ? "ready" : "signed-out";
}

export class GhError extends Error {}

/**
 * The key of the person signed in to `gh`, for the Live tab to read reports kept as GitHub
 * issues (v1.1 step 5). Held in memory only, never written anywhere.
 */
export async function ghToken(): Promise<string> {
  const g = gh();
  if (!g) throw new GhError("GitHub's command-line tool isn't installed. Install it and run: gh auth login");
  const r = await runProgram(g.file, [...g.pre, "auth", "token", "--hostname", "github.com"], { timeoutMs: 15_000 });
  const token = r.stdout.trim();
  if (r.code !== 0 || !token || /\s/.test(token)) throw new GhError("GitHub's command-line tool isn't signed in. Run: gh auth login");
  return token;
}

/**
 * Creates the issue and returns its address. The body goes through a file, never a command line.
 * Dev issues carry the `reviewist` label, which starts the agent workflow where the developer set
 * it up (v1.1 step 6). If the label can't be made (no permission), the issue goes without it.
 */
export async function createWithGh(repo: string, title: string, body: string, cwd: string): Promise<string> {
  const g = gh();
  if (!g) throw new GhError("GitHub's command-line tool isn't installed.");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "reviewist-issue-"));
  const file = path.join(dir, "body.md");
  try {
    fs.writeFileSync(file, body, "utf8");
    const base = [...g.pre, "issue", "create", "--repo", repo, "--title", title, "--body-file", file];
    let r = (await ensureAgentLabel(repo, cwd)) ? await runProgram(g.file, [...base, "--label", agentLabel], { cwd, timeoutMs: 60_000 }) : undefined;
    if (!r || r.code !== 0) r = await runProgram(g.file, base, { cwd, timeoutMs: 60_000 });
    const url = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+/.exec(r.stdout)?.[0];
    if (r.code !== 0 || !url) throw new GhError(`GitHub didn't create the issue: ${(r.stderr || r.stdout).trim().split("\n").slice(-3).join(" ") || `exit code ${r.code}`}`);
    return url;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
