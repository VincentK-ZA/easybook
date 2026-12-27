import assert from "node:assert/strict";
import test from "node:test";
import { routeChat } from "../src/router.ts";

import { database } from "./database.mjs";
const db = database();
const credentials = new Map();

async function chat(body, run, token) {
  const headers = token ? { "X-Chat": token, "X-Session": credentials.get(token) } : {};
  const request = new Request("https://example.com/chat", { method: "POST", body, headers });
  const response = await routeChat(request, db, async (owner, message) => {
    const reply = await run(message, owner);
    if (!reply.trim()) throw Error("Missing reply");
    return reply;
  });
  if (!token) credentials.set(response.headers.get("X-Chat"), response.headers.get("X-Session"));
  return response;
}

test("follow-ups reach the same Agent and new chats get separate IDs", async () => {
  const requests = [];
  const run = async (message, owner) => {
    requests.push({ message, owner });
    return "Which dates?";
  };
  const first = await chat(" Two guests ", run);
  assert.equal(await first.text(), "Which dates?");
  await chat("Friday", run, first.headers.get("X-Chat"));
  await chat("Hello", run);
  assert.equal(requests[0].message, "Two guests");
  assert.deepEqual(requests[0].owner, requests[1].owner);
  assert.notEqual(requests[0].owner.chat, requests[2].owner.chat);
});

test("rejects blank and oversized messages before inference", async () => {
  for (const message of ["  ", "a".repeat(2001)]) {
    assert.equal((await chat(message, assert.fail)).status, 400);
  }
});

test("handles missing replies and keeps provider errors private", async () => {
  for (const run of [
    async () => " ",
    async () => {
      throw Error("private");
    },
  ]) {
    const response = await chat("Hello", run);
    assert.equal(response.status, 502);
    assert.doesNotMatch(await response.text(), /private/);
  }
});

test("only the guest can restore a chat or send to it", async () => {
  const first = await chat("Hi", async () => "Hello");
  const other = await chat("Other", async () => "Hi");
  for (const method of ["GET", "POST"]) {
    const headers = {
      "X-Chat": first.headers.get("X-Chat"),
      "X-Session": other.headers.get("X-Session"),
    };
    const req = new Request("https://example.com/chat", {
      method,
      headers,
      body: method === "POST" ? "hi" : undefined,
    });
    assert.equal((await routeChat(req, db, assert.fail)).status, 403);
  }
  const restored = await routeChat(
    new Request("https://example.com/chat", { headers: first.headers }),
    db,
    async () => [],
  );
  assert.equal((await restored.json()).chats.length, 1);
});
