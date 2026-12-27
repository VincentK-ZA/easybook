import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

test("Think executes a streamed quote, feeds the results back and restores the chat", async (t) => {
  const root = ".cloudflare/output/v1/workers/default/bundle";
  const modules = ["index.js", ...readdirSync(root + "/assets").filter(f => f.endsWith(".js")).map(f => "assets/" + f)]
    .map(path => ({ type: "ESModule", path, contents: readFileSync(root + "/" + path, "utf8") }));
  modules.unshift({
    type: "ESModule", path: "test-worker.js",
    contents: `import { Conversation as Base } from "./index.js";
      export { default, Reserve } from "./index.js";
      export class Conversation extends Base {
        constructor(ctx, env) {
          super(ctx, { ...env, AI: {
            run: (_, input) => env.STREAM.fetch("https://test/", { method: "POST", body: JSON.stringify(input) })
          } });
        }
      }`,
  });
  const requests = [];
  const mf = new Miniflare(convertV4MiniflareOptions({ workers: [
    {
      name: "demo", modules, compatibilityDate: "2026-12-17", compatibilityFlags: ["nodejs_compat"],
      durableObjects: { Conversation: { className: "Conversation", useSQLite: true } },
      d1Databases: ["DB"],
      serviceBindings: {
        STREAM: async (req) => {
          requests.push(await req.json());
          const delta = requests.length === 1 ? {
            tool_calls: [{ index: 0, id: "call1", type: "function", function: {
              name: "quote", arguments: JSON.stringify({ arrival: "2099-01-01", departure: "2099-01-05", party: "2" }),
            } }],
          } : { content: "Here are the rooms." };
          const chunks = [
            { delta, finish_reason: null },
            { delta: {}, finish_reason: delta.tool_calls ? "tool_calls" : "stop" },
          ];
          const body = chunks.map(choice => "data: " + JSON.stringify({
            id: "completion", object: "chat.completion.chunk", created: 1, model: "mock",
            choices: [{ index: 0, ...choice }],
          }) + "\n\n").join("") + "data: [DONE]\n\n";
          return new Response(body, { headers: { "content-type": "text/event-stream" } });
        },
      },
    },
  ] }));
  t.after(() => mf.dispose());
  const db = await mf.getD1Database("DB", "demo");
  for (const sql of readFileSync("migrations/0001_demo.sql", "utf8").split(";"))
    if (sql.trim()) await db.prepare(sql).run();
  const url = "http://example.com/chat";
  const response = await mf.dispatchFetch(url, { method: "POST", body: "January 1 to 5, 2099, two guests" });
  const reply = await response.text();
  assert.equal(response.status, 200, reply);
  assert.equal(requests.length, 2);
  const result = requests[1].messages.at(-1);
  assert.equal(result.role, "tool");
  assert.match(result.content, /Studio/);
  assert.match(reply, /Studio .*ZAR 3800.00/);
  const headers = { "X-Session": response.headers.get("X-Session"), "X-Chat": response.headers.get("X-Chat") };
  const restored = await (await mf.dispatchFetch(url, { headers })).json();
  assert.equal(restored.messages.length, 2);
  assert.deepEqual(restored.messages[1], { role: "assistant", content: reply });
  const followup = await mf.dispatchFetch(url, { method: "POST", headers, body: "Remind me of the dates" });
  assert.equal(followup.status, 200);
  assert.ok(requests[2].messages.some((m) => m.role === "tool" && m.content.includes("Studio")));
  assert.equal(requests[2].messages.at(-1).content, "Remind me of the dates");
});
