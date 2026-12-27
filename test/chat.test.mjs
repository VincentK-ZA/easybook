import assert from "node:assert/strict";
import test from "node:test";
import worker from "../src/index.ts";

function chat(body, run) {
  const request = new Request("https://example.com/chat", { method: "POST", body });
  return worker.fetch(request, { AI: { run } });
}

test("only the latest guest message reaches the model", async () => {
  for (const message of ["Late check-in?", "Parking?"]) {
    const response = await chat(" " + message, async (model, { messages }) => {
      assert.match(model, /llama-3\.3/);
      assert.equal(messages[0].role, "system");
      assert.deepEqual(messages.slice(1), [{ role: "user", content: message }]);
      return { response: "Ask your host." };
    });
    assert.equal(response.status, 200);
    assert.equal(await response.text(), "Ask your host.");
  }
});

test("rejects blank and oversized messages before inference", async () => {
  for (const message of ["  ", "a".repeat(2001)]) {
    assert.equal((await chat(message, assert.fail)).status, 400);
  }
});

test("handles missing replies and keeps provider errors private", async () => {
  for (const run of [async () => ({ response: " " }), async () => { throw Error("private"); }]) {
    const response = await chat("Hello", run);
    assert.equal(response.status, 502);
    assert.doesNotMatch(await response.text(), /private/);
  }
});
