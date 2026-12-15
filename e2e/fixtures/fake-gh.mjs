// Stands in for GitHub's command-line tool in tests: `auth status` succeeds unless
// FAKE_GH_SIGNED_OUT is set (`auth token` prints a stand-in key), and `issue create` records what it was given in FAKE_GH_LOG
// and prints an issue address. `label create` succeeds unless FAKE_GH_NO_LABEL is set. `secret set` reads the
// secret from standard input, as the real one does, and records it in FAKE_GH_SECRETS (FAKE_GH_SECRET_FAILS makes it fail).
// Every call's arguments are appended to FAKE_GH_CALLS, one JSON line each.
import fs from "node:fs";

const args = process.argv.slice(2);
const at = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
if (process.env.FAKE_GH_CALLS) fs.appendFileSync(process.env.FAKE_GH_CALLS, `${JSON.stringify(args)}\n`);
if (args[0] === "auth" && args[1] === "token" && !process.env.FAKE_GH_SIGNED_OUT) {
  console.log("gho_fake_token");
  process.exit(0);
}
if (args[0] === "auth") process.exit(process.env.FAKE_GH_SIGNED_OUT ? 1 : 0);
if (args[0] === "label" && args[1] === "create") process.exit(process.env.FAKE_GH_NO_LABEL ? 1 : 0);
if (args[0] === "secret" && args[1] === "set") {
  const value = fs.readFileSync(0, "utf8");
  if (process.env.FAKE_GH_SECRET_FAILS) {
    console.error("HTTP 403: Resource not accessible");
    process.exit(1);
  }
  if (process.env.FAKE_GH_SECRETS) fs.writeFileSync(process.env.FAKE_GH_SECRETS, JSON.stringify({ name: args[2], repo: at("--repo"), app: at("--app"), value }));
  process.exit(0);
}
if (args[0] === "issue" && args[1] === "create") {
  const record = { repo: at("--repo"), title: at("--title"), body: fs.readFileSync(at("--body-file"), "utf8"), label: at("--label") };
  if (process.env.FAKE_GH_LOG) fs.writeFileSync(process.env.FAKE_GH_LOG, JSON.stringify(record));
  console.log(`https://github.com/${record.repo}/issues/12`);
  process.exit(0);
}
process.exit(2);
