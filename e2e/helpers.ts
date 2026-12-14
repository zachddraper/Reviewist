// Shared by the full-flow tests: a copy of the plain sample app, connected and running behind Reviewist.
import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const root = path.resolve(fileURLToPath(import.meta.url), "../..");
export const cli = path.join(root, "dist", "app", "cli.js");
const builtCli = cli;

export function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const s = net.createServer().listen(0, "127.0.0.1", () => {
      const { port } = s.address() as net.AddressInfo;
      s.close(() => resolve(port));
    });
  });
}

export function getPage(port: number, host = `phone.example:${port}`): Promise<string> {
  return new Promise((resolve, reject) => {
    http
      .get({ host: "127.0.0.1", port, path: "/", headers: { accept: "text/html", host } }, (res) => {
        let body = "";
        res.on("data", (c) => (body += c));
        res.on("end", () => resolve(body));
      })
      .on("error", reject);
  });
}

export async function waitFor<T>(fn: () => Promise<T>, ms = 15_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    try {
      return await fn();
    } catch (err) {
      if (Date.now() > end) throw err;
      await new Promise((r) => setTimeout(r, 200));
    }
  }
}

export type SampleApp = {
  dir: string;
  port: number;
  env: NodeJS.ProcessEnv;
  reviewist(...args: string[]): string;
  /** Starts the dev script's command, as npm would. */
  start(): Promise<ChildProcess>;
};

/**
 * A fresh copy of the plain sample app in a git repository, with its own Reviewist home.
 * `options.cli` runs another copy of Reviewist; `options.env` adds to its environment.
 */
export async function sampleApp(options: { cli?: string; env?: NodeJS.ProcessEnv; stdio?: "ignore" | "pipe" } = {}): Promise<SampleApp> {
  const cli = options.cli ?? builtCli;
  if (!fs.existsSync(cli)) throw new Error("Build first: npm run build");
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "rv-e2e-home-"));
  const env = { ...process.env, ...options.env, REVIEWIST_HOME: home };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "rv-e2e-app-"));
  fs.cpSync(path.join(root, "e2e", "fixtures", "plain-app"), dir, { recursive: true });
  const port = await freePort();
  const pkgFile = path.join(dir, "package.json");
  fs.writeFileSync(pkgFile, fs.readFileSync(pkgFile, "utf8").replace("--port 4870", `--port ${port}`));
  execFileSync("git", ["init", "-q"], { cwd: dir });
  const reviewist = (...args: string[]) => execFileSync(process.execPath, [cli, ...args], { cwd: dir, env, encoding: "utf8" });
  return {
    dir,
    port,
    env,
    reviewist,
    async start() {
      const child = spawn(process.execPath, [cli, "dev", "--", "node", "server.mjs", "--port", String(port)], { cwd: dir, env, stdio: options.stdio ?? "ignore" });
      await waitFor(async () => {
        if (!(await getPage(port)).includes("<title>Plain")) throw new Error("dev server not up yet");
      });
      return child;
    },
  };
}
