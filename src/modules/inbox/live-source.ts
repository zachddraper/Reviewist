/**
 * Where the Live tab reads a live app's reports (v1.1 step 5): the setting `feedback.source`, and
 * the reviewer key kept in Reviewist's home on the PC, never in the project.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { reviewistHome } from "../../core/home.ts";

export class LiveError extends Error {}

export type LiveSource = { kind: "route"; url: string } | { kind: "github"; repo: string };

const local = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Reads `feedback.source`: the live app's feedback route (https; http only on this PC, for
 * trying it), or `github:owner/repo` when reports go to GitHub issues. Undefined when it's empty.
 */
export function parseSource(text: string | undefined): LiveSource | undefined {
  const t = (text ?? "").trim();
  if (t === "") return undefined;
  const gh = /^github:([\w.-]+\/[\w.-]+)$/.exec(t);
  if (gh) return { kind: "github", repo: gh[1] as string };
  let url: URL;
  try {
    url = new URL(t);
  } catch {
    throw new LiveError("feedback.source is the live app's feedback route, such as https://app.example.com/api/feedback, or github:owner/repo.");
  }
  if (url.username || url.password) throw new LiveError("Leave the sign-in out of the address: Reviewist uses the reviewer key.");
  if (url.hash) throw new LiveError("The feedback route's address can't have a # part.");
  if (url.protocol !== "https:" && !(url.protocol === "http:" && local.has(url.hostname))) {
    throw new LiveError("The feedback route must use https (http only for an app on this PC), so the reviewer key never travels in the clear.");
  }
  return { kind: "route", url: url.toString() };
}

/** What the Live tab says it reads. */
export const sourceLabel = (s: LiveSource) => (s.kind === "github" ? `GitHub issues in ${s.repo}` : new URL(s.url).host);

const keyPattern = /^rvk_[A-Za-z0-9_-]{32,200}$/;
const keysDir = () => path.join(reviewistHome(), "live-keys");
const keyFile = (abbreviation: string) => {
  if (!/^[A-Z0-9]{1,10}$/.test(abbreviation)) throw new LiveError(`${abbreviation} isn't an app abbreviation.`);
  return path.join(keysDir(), `${abbreviation}.key`);
};

/** A new reviewer key, for the live app's `feedbackHandler({ reviewerKey })`. */
export function newReviewerKey(): string {
  return `rvk_${crypto.randomBytes(32).toString("base64url")}`;
}

export function isReviewerKey(key: string): boolean {
  return keyPattern.test(key);
}

/** Keeps an app's reviewer key in Reviewist's home, readable by this user only. */
export function saveReviewerKey(abbreviation: string, key: string): void {
  const k = key.trim();
  if (!isReviewerKey(k)) throw new LiveError("That isn't a reviewer key. Make one with: reviewist live key");
  fs.mkdirSync(keysDir(), { recursive: true, mode: 0o700 });
  const file = keyFile(abbreviation);
  fs.writeFileSync(file, `${k}\n`, { mode: 0o600 });
  fs.chmodSync(file, 0o600);
}

export function readReviewerKey(abbreviation: string): string | undefined {
  try {
    const k = fs.readFileSync(keyFile(abbreviation), "utf8").trim();
    return isReviewerKey(k) ? k : undefined;
  } catch {
    return undefined;
  }
}

/** Removes an app's reviewer key (`reviewist live forget`, and disconnect). */
export function forgetReviewerKey(abbreviation: string): boolean {
  try {
    fs.rmSync(keyFile(abbreviation));
    return true;
  } catch {
    return false;
  }
}
