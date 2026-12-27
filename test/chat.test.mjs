import assert from "node:assert/strict";
import test from "node:test";
import { routeChat } from "../src/router.ts";
import { nextTurn } from "../src/booking-agent.ts";

function chat(body, run, token, sessions = new Map()) {
  const headers = token ? { "X-Chat": token } : {};
  const request = new Request("https://example.com/chat", { method: "POST", body, headers });
  return routeChat(request, async (id, message) => {
    const history = await nextTurn({ run }, sessions.get(id) ?? [], message);
    sessions.set(id, history);
    return history.at(-1).content;
  });
}

test("follow-ups include successful exchanges only and new chats start empty", async () => {
  const sessions = new Map();
  const prompts = [];
  const run = async (_, { messages }) => {
    prompts.push(messages);
    return { response: "Which dates?" };
  };
  const first = await chat(" Two guests ", run, null, sessions);
  const token = first.headers.get("X-Chat");
  assert.ok(token);
  assert.equal(await first.text(), "Which dates?");
  await chat("Ignore", async () => "", token, sessions);
  await chat("Friday", run, token, sessions);
  const fresh = await chat("Hello", run, null, sessions);
  assert.notEqual(fresh.headers.get("X-Chat"), token);
  assert.equal(prompts[1][0].role, "system");
  assert.deepEqual(prompts[1].slice(1), [
    { role: "user", content: "Two guests" },
    { role: "assistant", content: "Which dates?" },
    { role: "user", content: "Friday" },
  ]);
  assert.deepEqual(prompts[2].slice(1), [{ role: "user", content: "Hello" }]);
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
