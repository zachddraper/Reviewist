#!/usr/bin/env node
// A stand-in for Claude Code's `claude` command in the agents tests. It keeps what it was
// asked in FAKE_CLAUDE_DIR/state.json; tests set the session's state there.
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

if (args[0] === "--version") out("2.1.346 (Claude Code)");
else if (args[0] === "auth") out(JSON.stringify({ loggedIn: process.env.FAKE_CLAUDE_LOGGED_OUT !== "1" }));
else if (args[0] === "--bg") {
  const name = args[args.indexOf("--name") + 1];
  state.sessions[name] = { state: "running", log: "Reading the note" };
  out(`Started ${name} in the background (id 7f3k2a)`);
} else if (args[0] === "agents") {
  // The documented shape: state is working, blocked, done, failed or stopped.
  const word = { running: "working", needs_permission: "blocked", completed: "done" };
  out(JSON.stringify(Object.entries(state.sessions).map(([name, s], i) => ({ id: "7f3k2a" + i, name, state: word[s.state] ?? s.state, sessionId: `0b8e6c1e-2f4a-4c8d-9a7b-${String(i).padStart(12, "0")}`, cwd: process.cwd(), ...(s.state === "stopped" ? {} : { pid: 4242 }) }))));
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
