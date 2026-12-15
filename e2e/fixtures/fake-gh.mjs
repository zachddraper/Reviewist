// Stands in for GitHub's command-line tool in tests: `auth status` succeeds unless
// FAKE_GH_SIGNED_OUT is set (`auth token` prints a stand-in key), and `issue create` records what it was given in FAKE_GH_LOG
// and prints an issue address.
import fs from "node:fs";

const args = process.argv.slice(2);
if (args[0] === "auth" && args[1] === "token" && !process.env.FAKE_GH_SIGNED_OUT) {
  console.log("gho_fake_token");
  process.exit(0);
}
if (args[0] === "auth") process.exit(process.env.FAKE_GH_SIGNED_OUT ? 1 : 0);
if (args[0] === "issue" && args[1] === "create") {
  const at = (flag) => args[args.indexOf(flag) + 1];
  const record = { repo: at("--repo"), title: at("--title"), body: fs.readFileSync(at("--body-file"), "utf8") };
  if (process.env.FAKE_GH_LOG) fs.writeFileSync(process.env.FAKE_GH_LOG, JSON.stringify(record));
  console.log(`https://github.com/${record.repo}/issues/12`);
  process.exit(0);
}
process.exit(2);
