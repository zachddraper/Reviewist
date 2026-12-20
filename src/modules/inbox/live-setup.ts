/**
 * Setting up the Live window (decision 0037): the last part of `reviewist setup`, and
 * `reviewist live set`. Finds whether the app uses the feedback package, finds the reviewer key
 * by itself (the app's `.env.local` / `.env`, or the key kept on this PC), and when the live
 * address is the app itself on this PC writes the key to the app's `.env.local`.
 */
import fs from "node:fs";
import path from "node:path";
import type { Database } from "../../core/db/index.ts";
import { setSetting } from "../settings/index.ts";
import type { App } from "../setup/index.ts";
import { liveProblem, liveReader } from "./live-api.ts";
import { forgetLiveList } from "./live-routes.ts";
import { forgetReviewerKey, isReviewerKey, LiveError, type LiveSource, newReviewerKey, parseSource, readReviewerKey, saveReviewerKey, sourceLabel } from "./live-source.ts";

export const keyVariable = "REVIEWIST_REVIEWER_KEY";
const serverEntry = "reviewist/feedback/server";

/** Whether the app can have a Live window: it depends on `reviewist` and imports the server entry. */
export type FeedbackUse = "uses" | "no-package" | "no-route";

const skipped = new Set(["node_modules", ".git", ".next", "dist", "build", "out", "coverage", "reviewist", ".turbo", ".vercel"]);
const codeFile = /\.(?:[cm]?[jt]sx?)$/;

export function feedbackUse(appDir: string): FeedbackUse {
  let pkg: { dependencies?: Record<string, string>; devDependencies?: Record<string, string> };
  try {
    pkg = JSON.parse(readText(path.join(appDir, "package.json")) ?? "{}");
  } catch {
    return "no-package";
  }
  if (!pkg.dependencies?.reviewist && !pkg.devDependencies?.reviewist) return "no-package";
  return importsServerEntry(appDir) ? "uses" : "no-route";
}

/** Looks through the app's own code (not its dependencies or build output) for the server entry. */
function importsServerEntry(appDir: string): boolean {
  const queue = [appDir];
  let seen = 0;
  while (queue.length && seen < 5000) {
    const dir = queue.shift() as string;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (!skipped.has(e.name) && !e.name.startsWith(".")) queue.push(full);
      } else if (e.isFile() && codeFile.test(e.name)) {
        seen++;
        try {
          if (fs.statSync(full).size < 1_000_000 && fs.readFileSync(full, "utf8").includes(serverEntry)) return true;
        } catch {
          // Unreadable: not ours to judge.
        }
      }
    }
  }
  return false;
}

/**
 * A text file as text, whatever wrote it: UTF-8 with or without a BOM, or UTF-16 with its BOM
 * (Windows PowerShell's `>` and `Out-File` write that). Undefined when there's no file.
 */
export function readText(file: string): string | undefined {
  let bytes: Buffer;
  try {
    bytes = fs.readFileSync(file);
  } catch {
    return undefined;
  }
  return decode(bytes).text;
}

function decode(bytes: Buffer): { text: string; plain: boolean } {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return { text: bytes.subarray(2).toString("utf16le"), plain: false };
  if (bytes[0] === 0xfe && bytes[1] === 0xff) {
    const swapped = Buffer.from(bytes.subarray(2));
    swapped.swap16();
    return { text: swapped.toString("utf16le"), plain: false };
  }
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return { text: bytes.subarray(3).toString("utf8"), plain: false };
  return { text: bytes.toString("utf8"), plain: true };
}

/** The value of `REVIEWIST_REVIEWER_KEY` in a dotenv text, quotes and `export` allowed. */
export function keyInEnv(text: string): string | undefined {
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?REVIEWIST_REVIEWER_KEY\s*=\s*(.*?)\s*$/.exec(line);
    if (!m) continue;
    const value = (m[1] as string).replace(/\s+#.*$/, "").replace(/^(['"])(.*)\1$/, "$2").trim();
    if (isReviewerKey(value)) return value;
  }
  return undefined;
}

export type FoundKey = { key: string; from: string };

/** The app's reviewer key: in its `.env.local` or `.env`, else the one kept on this PC for it. */
export function findReviewerKey(appDir: string, abbreviation: string): FoundKey | undefined {
  for (const name of [".env.local", ".env"]) {
    const text = readText(path.join(appDir, name));
    const key = text === undefined ? undefined : keyInEnv(text);
    if (key) return { key, from: name };
  }
  const saved = readReviewerKey(abbreviation);
  return saved ? { key: saved, from: "this PC (reviewist live key)" } : undefined;
}

const local = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** A feedback route on this PC is the app itself, such as the Next.js example. */
export function isAppItself(source: LiveSource): boolean {
  return source.kind === "route" && local.has(new URL(source.url).hostname);
}

/**
 * Puts the key in the app's `.env.local`, as UTF-8 without a BOM so every framework reads it.
 * A file another program wrote as UTF-16 or with a BOM is rewritten as plain UTF-8; a line
 * already naming the variable is replaced, everything else is kept.
 */
export function writeEnvKey(appDir: string, key: string): { file: string; rewrote: boolean } {
  if (!isReviewerKey(key)) throw new LiveError("That isn't a reviewer key.");
  const file = path.join(appDir, ".env.local");
  let text = "";
  let rewrote = false;
  if (fs.existsSync(file)) {
    const d = decode(fs.readFileSync(file));
    text = d.text;
    rewrote = !d.plain;
  }
  const line = `${keyVariable}=${key}`;
  const lines = text === "" ? [] : text.replace(/\r?\n$/, "").split(/\r?\n/);
  const at = lines.findIndex((l) => /^\s*(?:export\s+)?REVIEWIST_REVIEWER_KEY\s*=/.test(l));
  if (at >= 0) lines[at] = line;
  else lines.push(line);
  fs.writeFileSync(file, Buffer.from(`${lines.join("\n")}\n`, "utf8"), { mode: 0o600 });
  return { file, rewrote };
}

export type LiveSetupIo = {
  /** Asks in a terminal and returns the answer as typed; undefined when nothing can be asked. */
  ask?: (question: string) => Promise<string>;
  say: (line: string) => void;
  /** Off: don't call the live app afterwards to see that it answers (tests). */
  tryIt?: boolean;
};

export type LiveSetupResult = "skipped" | "set";

/**
 * Sets where the Live window reads the live app's reports. `address` given: that one (`live
 * set`); otherwise asked (Enter skips). `key` given: that key (`live set --key`).
 */
export async function setUpLive(db: Database, app: App, appDir: string, io: LiveSetupIo, given: { address?: string; key?: string } = {}): Promise<LiveSetupResult> {
  let source: LiveSource | undefined;
  if (given.address !== undefined) source = parseSource(given.address);
  else {
    if (!io.ask) return "skipped";
    for (let tries = 0; tries < 3 && !source; tries++) {
      const typed = await io.ask("Live app's feedback address, such as https://app.example.com/api/feedback, or github:owner/repo (Enter skips): ");
      if (typed.trim() === "") break;
      try {
        source = parseSource(typed);
      } catch (err) {
        if (!(err instanceof LiveError)) throw err;
        io.say(err.message);
      }
    }
    if (!source) {
      io.say(`Live skipped. Set it later with: reviewist live set <address> --app ${app.abbreviation}`);
      return "skipped";
    }
  }
  if (!source) throw new LiveError("Give the live app's feedback route, such as https://app.example.com/api/feedback, or github:owner/repo.");

  if (source.kind === "github") forgetReviewerKey(app.abbreviation);
  else {
    const itself = isAppItself(source);
    let key = given.key;
    if (key !== undefined && !isReviewerKey(key)) throw new LiveError("That isn't a reviewer key. Make one with: reviewist live key");
    if (key === undefined) {
      const found = findReviewerKey(appDir, app.abbreviation);
      if (found) {
        key = found.key;
        io.say(`Reviewer key found in ${found.from}: ${key}`);
      }
    }
    let made = false;
    if (key === undefined) {
      if (itself) {
        key = newReviewerKey();
        made = true;
      } else if (io.ask) {
        const typed = (await io.ask("No reviewer key found for this app. Paste the live app's key, or press Enter to make a new one: ")).trim();
        if (typed === "") {
          key = newReviewerKey();
          made = true;
        } else if (!isReviewerKey(typed)) throw new LiveError(`That isn't a reviewer key: ${typed}`);
        else {
          key = typed;
          io.say(`Using the key you typed: ${key}`);
        }
      } else throw new LiveError(`No reviewer key found for ${app.name}. Pass --key, or make one with: reviewist live key`);
    }
    saveReviewerKey(app.abbreviation, key);
    if (itself) {
      const already = keyInEnv(readText(path.join(appDir, ".env.local")) ?? "") === key;
      if (!already) {
        const { file, rewrote } = writeEnvKey(appDir, key);
        io.say(`${made ? "Made a reviewer key and wrote" : "Wrote"} ${keyVariable} to ${file}${rewrote ? " (rewritten as UTF-8, which every framework reads)" : ""}. Restart the dev server if it doesn't pick it up.`);
      }
    } else {
      io.say(`${made ? "Made a reviewer key. " : ""}Put this line in the live host's server-only settings (environment variables):`);
      io.say(`  ${keyVariable}=${key}`);
      io.say(`and pass it to feedbackHandler({ reviewerKey: process.env.${keyVariable}, ... }). Keep it secret.`);
    }
  }
  setSetting(db, "feedback.source", source.kind === "route" ? source.url : `github:${source.repo}`, { appId: app.id });
  forgetLiveList(app.abbreviation);
  io.say(`The Live window of ${app.name} reads ${sourceLabel(source)}.`);
  if (io.tryIt === false) return "set";
  try {
    const n = (await (await liveReader(db, app)).api.all()).length;
    io.say(`It answered: ${n} report${n === 1 ? "" : "s"}.`);
  } catch (err) {
    io.say(`It didn't answer yet: ${liveProblem(err)}`);
  }
  return "set";
}

/** What setup says when the app can't have a Live window yet. */
export function feedbackMissing(use: Exclude<FeedbackUse, "uses">): string {
  return use === "no-package"
    ? `Live skipped: this app doesn't use Reviewist's feedback package. To add it, run npm install reviewist and serve feedbackHandler from reviewist/feedback/server in a route (see "Feedback from live apps" in the README), then run reviewist setup again.`
    : `Live skipped: the app depends on reviewist but no code imports ${serverEntry}. Serve feedbackHandler from it in a route (such as app/api/feedback/route.ts), then run reviewist setup again.`;
}
