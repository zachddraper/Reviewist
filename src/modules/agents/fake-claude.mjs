#!/usr/bin/env node
// A stand-in for Claude Code's `claude` command in the agents tests. It keeps what it was
// asked in FAKE_CLAUDE_DIR/state.json; tests set the session's state there.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const dir = process.env.FAKE_CLAUDE_DIR;
const file = path.join(dir, "state.json");
const load = () => (fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { sessions: {}, calls: [] });
const state = load();
const args = process.argv.slice(2);
state.calls.push({ args, cwd: process.cwd() });
const save = () => fs.writeFileSync(file, JSON.stringify(state));
const out = (s) => process.stdout.write(s + "\n");

/**
 * With FAKE_CLAUDE_ACT=1 the stand-in does what the prompt asks, with the Reviewist command it
 * names (e2e only, since the command needs Reviewist's own database): the first turn posts a plan
 * that asks, and a resumed turn makes the "change" once the developer said OK.
 */
function act(prompt, resumed) {
  if (process.env.FAKE_CLAUDE_ACT !== "1") return;
  // A live app's report (v1.1 step 5) is read and answered with `live` instead of `note`. The
  // command is matched whole, since on Windows the prompt reaches a .cmd as one line.
  const m = /(node '[^']+'|reviewist) (note|live) show (\S+) --app (\S+)/.exec(prompt);
  if (!m) return;
  const [, cli, kind, id, app] = m;
  // Run without a shell, so quoting is the same on every OS.
  const js = /^node '(.+)'$/.exec(cli)?.[1];
  const run = (rest, input) => {
    const args = [kind, ...rest, "--app", app];
    const opts = { input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] };
    return js ? execFileSync(process.execPath, [js, ...args], opts) : execFileSync("reviewist", args, { ...opts, shell: process.platform === "win32" });
  };
  if (!resumed) {
    run(["status", id, "In progress"]);
    run(["reply", id, "--by", "Claude", "--ask", "--text", "-"], "Found it: the footer row doesn't wrap.\nPlan: let it wrap and add a gap. OK to go ahead?");
    return;
  }
  const note = JSON.parse(run(["show", id, "--json"]));
  const answer = [...note.replies].reverse().find((r) => r.author !== "agent")?.text ?? "";
  if (/\bok\b/i.test(answer)) {
    run(["reply", id, "--by", "Claude", ...(kind === "note" ? ["--agent"] : []), "--text", "-"], "Done: the footer row wraps now. Check it at 360 px wide.");
    run(["status", id, "Ready to check"]);
  } else run(["reply", id, "--by", "Claude", "--ask", "--text", "-"], "New plan, as you asked. OK to go ahead?");
}

if (args[0] === "--version") out("2.1.346 (Claude Code)");
else if (args[0] === "auth") out(JSON.stringify({ loggedIn: process.env.FAKE_CLAUDE_LOGGED_OUT !== "1" }));
else if (args[0] === "--bg") {
  const name = args[args.indexOf("--name") + 1];
  state.sessions[name] = { state: "running", log: "Reading the note" };
  act(args.at(-1), false);
  if (process.env.FAKE_CLAUDE_ACT === "1") state.sessions[name].state = "idle";
  out(`Started ${name} in the background (id 7f3k2a)`);
} else if (args[0] === "--resume") {
  // claude --resume <session id> --bg <prompt>. As the real one, it continues the session only
  // when it's stopped and given no other flags; otherwise it starts a copy under a new name.
  const names = Object.keys(state.sessions);
  const own = names.find((_, i) => `0b8e6c1e-2f4a-4c8d-9a7b-${String(i).padStart(12, "0")}` === args[1]);
  const copy = !own || state.sessions[own].state !== "stopped" || args.length !== 4;
  const name = copy ? `copy-${names.length}` : own;
  state.sessions[name] = { state: "running", log: "Reading your answer", resumed: args[1], ...(copy ? { copy: true } : {}) };
  act(args.at(-1), true);
  if (process.env.FAKE_CLAUDE_ACT === "1") state.sessions[name].state = "idle";
  out(copy ? `note: started a copy as ${name}` : `backgrounded · ${name}`);
} else if (args[0] === "agents") {
  // The real shape: state is working, blocked, done, failed or stopped. A turn that ended
  // leaves the process alive as blocked with status idle, waiting for its next prompt.
  const word = { running: "working", needs_permission: "blocked", completed: "done", idle: "blocked" };
  out(JSON.stringify(Object.entries(state.sessions).map(([name, s], i) => ({ id: "7f3k2a" + i, name, state: word[s.state] ?? s.state, ...(s.state === "idle" ? { status: "idle" } : {}), sessionId: `0b8e6c1e-2f4a-4c8d-9a7b-${String(i).padStart(12, "0")}`, cwd: process.cwd(), ...(s.state === "stopped" ? {} : { pid: 4242 }) }))));
} else if (args[0] === "logs") out(`\u001b[2m╭──╮\u001b[0m\n> ${state.sessions[args[1]]?.log ?? ""}\n`);
else if (args[0] === "stop") {
  const name = Object.keys(state.sessions).find((n, i) => n === args[1] || args[1] === "7f3k2a" + i);
  if (name) state.sessions[name].state = "stopped";
} else {
  process.stderr.write("fake claude: unknown command\n");
  save();
  process.exit(2);
}
save();
