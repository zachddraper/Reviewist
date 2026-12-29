import assert from "node:assert/strict";
import { test } from "node:test";
import { sendsOnEnter } from "./enter-sends.ts";

test("Enter sends, Shift+Enter is a new line, and composing never sends", () => {
  assert.equal(sendsOnEnter({ key: "Enter", shiftKey: false }), true);
  assert.equal(sendsOnEnter({ key: "Enter", shiftKey: false, isComposing: false, keyCode: 13 }), true);
  assert.equal(sendsOnEnter({ key: "Enter", shiftKey: true }), false);
  assert.equal(sendsOnEnter({ key: "Enter", shiftKey: false, isComposing: true }), false);
  assert.equal(sendsOnEnter({ key: "Enter", shiftKey: false, keyCode: 229 }), false);
  assert.equal(sendsOnEnter({ key: "a", shiftKey: false }), false);
});
