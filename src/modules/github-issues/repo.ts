/** Which GitHub repository a project's issues go to: the one its git remote `origin` names. */
import { remoteUrl } from "../../core/git.ts";

const forms = [
  /^https:\/\/(?:[^@/]+@)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i,
  /^(?:ssh:\/\/)?git@github\.com[:/]([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i,
];

/** "owner/name" from a GitHub remote address, or undefined for any other address. */
export function parseGithubRemote(url: string): string | undefined {
  for (const f of forms) {
    const m = f.exec(url.trim());
    if (m) return `${m[1]}/${m[2]}`;
  }
  return undefined;
}

/** The project's GitHub repository as "owner/name", or why there isn't one. */
export function githubRepo(projectDir: string): { repo: string } | { problem: string } {
  const url = remoteUrl(projectDir);
  if (!url) return { problem: "This project has no git remote named origin, so Reviewist doesn't know its GitHub repository." };
  const repo = parseGithubRemote(url);
  return repo ? { repo } : { problem: "This project's git remote origin isn't on GitHub." };
}
