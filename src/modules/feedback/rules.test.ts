import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { FeedbackInputError } from "./checks.ts";
import { feedbackHandler } from "./handler.ts";
import { checkPerson, type FeedbackPerson, reportRules } from "./rules.ts";
import { memoryStore } from "./test-store.ts";

const ann: FeedbackPerson = { id: "u-ann", name: "Ann" };
const rae: FeedbackPerson = { id: "u-rae", name: "Rae", reviewer: true };

async function setup() {
  const store = memoryStore();
  const rules = reportRules({ store, onError: (e) => assert.fail(String(e)) });
  const { id } = await rules.send(ann, { kind: "bug", text: "The save button does nothing" });
  return { store, rules, id };
}

const refused = (status: number, message: RegExp) => (e: unknown) => e instanceof FeedbackInputError && e.status === status && message.test(e.message);

describe("an agent's reply for a reviewer", () => {
  test("internal: saved as the agent's, and the user never sees it", async () => {
    const { rules, store, id } = await setup();
    const report = await rules.replyAsAgent(rae, "Claude", { id, text: "Looks like the API", visibility: "internal" });
    const { at, ...reply } = report.replies[0]!;
    assert.ok(!Number.isNaN(Date.parse(at)));
    assert.deepEqual(reply, { by: "Claude, for Rae", text: "Looks like the API", author: "agent", visibility: "internal" });
    assert.deepEqual((await rules.read(rae, id)).replies, report.replies);
    assert.equal((store.saved.get(id) as { replies: unknown[] }).replies.length, 1);
    assert.deepEqual((await rules.read(ann, id)).replies, []);
    assert.deepEqual((await rules.list(ann))[0]!.replies, []);
  });

  test("public: the user sees it, marked as the agent's", async () => {
    const { rules, id } = await setup();
    await rules.replyAsAgent(rae, "Claude", { id, text: "Fixed in the next update", visibility: "public" });
    const [reply] = (await rules.read(ann, id)).replies;
    assert.deepEqual([reply!.text, reply!.author, reply!.visibility], ["Fixed in the next update", "agent", "public"]);
  });

  test("an internal reply on the reviewer's own report stays out of their My reports", async () => {
    const { rules } = await setup();
    const { id } = await rules.send(rae, { kind: "bug", text: "Mine" });
    await rules.replyAsAgent(rae, "Claude", { id, text: "secret", visibility: "internal" });
    assert.ok(!JSON.stringify(await rules.list(rae)).includes("secret"));
    assert.ok(JSON.stringify(await rules.list(rae, { all: true })).includes("secret"));
  });

  test("refused, and nothing saved: not a reviewer, no visibility, no text, too long, no such report", async () => {
    const { rules, store, id } = await setup();
    await assert.rejects(rules.replyAsAgent(ann, "Claude", { id, text: "x", visibility: "public" }), refused(403, /reviewer/));
    await assert.rejects(rules.replyAsAgent(rae, "Claude", { id, text: "x" }), refused(400, /public or internal/));
    await assert.rejects(rules.replyAsAgent(rae, "Claude", { id, text: " ", visibility: "public" }), refused(400, /text is empty/));
    await assert.rejects(rules.replyAsAgent(rae, "Claude", { id, text: "x".repeat(20_001), visibility: "public" }), refused(400, /at most/));
    await assert.rejects(rules.replyAsAgent(rae, "Claude", { id: "999", text: "x", visibility: "public" }), refused(404, /no such report/));
    assert.deepEqual((store.saved.get(id) as { replies: unknown[] }).replies, []);
  });

  test("the feedback route can't be asked for one", async () => {
    const { store, id } = await setup();
    const handle = feedbackHandler({ store, identify: () => rae });
    const post = (body: unknown) => handle(new Request("https://app.example/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
    for (const action of ["replyAsAgent", "agent"]) assert.equal((await post({ action, agent: "Claude", id, text: "x", visibility: "public" })).status, 400);
    const res = await post({ action: "reply", id, text: "x", visibility: "public", author: "agent", agent: "Claude", by: "Claude" });
    const { report } = (await res.json()) as { report: { replies: { by: string; author: string }[] } };
    assert.deepEqual(report.replies.map((r) => [r.by, r.author]), [["Rae", "developer"]]);
  });
});

test("a broken answer about who is asking names the code that gave it", () => {
  assert.throws(() => checkPerson({ name: "x" }, "person"), /^Error: person must return/);
  assert.equal(checkPerson(null, "person"), undefined);
  assert.equal(checkPerson({ id: "a", reviewer: "yes" }, "person")?.reviewer, false);
});
