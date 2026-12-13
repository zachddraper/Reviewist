// `npm run follow -- <branch>`: switches this Reviewist folder to a branch on GitHub and builds
// it, so dev auto-update (decision 0006) follows that branch from then on. Fast-forward only.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { followBranch } from "../src/core/dev-update/index.ts";

const root = path.resolve(fileURLToPath(import.meta.url), "../..");
const branch = process.argv[2];
if (!branch) {
  console.error("Which branch? Such as: npm run follow -- dev");
  process.exit(2);
}
try {
  console.log(await followBranch(root, branch, { log: (t) => console.log(t) }));
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
