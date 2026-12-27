import { logger } from "../src/debug.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { database } from "./database.mjs";
import { provider } from "../src/provider.ts";
import { turn } from "../src/booking-agent.ts";

const stay = { arrival: "2099-01-01", departure: "2099-01-03", party: 2 };
function setup() {
  const db = database();
  db.sqlite.exec(`INSERT INTO guests VALUES ('demo','a','s'),('demo','b','t');
    INSERT INTO chats VALUES ('demo','a','1','A'),('demo','a','2','B'),('demo','b','3','C');`);
  const guest = (guest, chat) => provider(db, { business: "demo", guest, chat });
  return { db, p: guest("a", "1"), same: guest("a", "2"), other: guest("b", "3") };
}

test("retry, competing offers, adjacent dates and scoped cancellation", async () => {
  const { p, same, other } = setup();
  const [a] = await p.quotes(stay);
  const [b] = await other.quotes(stay);
  assert.equal(a.total, 190000);
  await p.create(a);
  await p.create(a);
  await other.create(b);
  await Promise.all([p.settle(a.id), other.settle(b.id)]);
  assert.deepEqual(
    (await same.list()).map((r) => r.status),
    ["confirmed"],
  );
  assert.equal((await other.list())[0].status, "superseded");
  assert.equal(await other.cancel(a.id), null);
  assert.equal((await p.quotes(stay)).length, 2);
  assert.equal(
    (await p.quotes({ ...stay, arrival: stay.departure, departure: "2099-01-04" })).length,
    3,
  );
  await same.cancel(a.id);
  assert.equal((await p.create(a)).status, "cancelled");
  assert.equal((await p.quotes(stay)).length, 3);
});

test("pending groups do not hold inventory and approval cannot override repricing", async () => {
  const { db, p } = setup();
  const group = { ...stay, party: 6 };
  const [q] = await p.quotes(group);
  assert.equal((await p.create(q)).status, "pending_approval");
  await p.settle(q.id);
  assert.equal((await p.quotes(group)).length, 1);
  db.sqlite.exec("UPDATE reservations SET status='processing'; UPDATE units SET nightly=1");
  await p.settle(q.id);
  assert.equal((await p.list())[0].status, "superseded");
  for (const input of [
    { party: 1.2 },
    { party: 9 },
    { arrival: "2098-02-30" },
    { departure: stay.arrival },
  ]) {
    assert.deepEqual(await p.quotes({ ...stay, ...input }), []);
  }
});

function model(...responses) {
  return {
    async run(_, { messages, tools }) {
      assert.deepEqual(tools.map((t) => t.function.name), ["quote", "bookings", "book", "cancel"]);
      const next = responses.shift();
      assert.ok(next);
      return typeof next === "function" ? next(messages) : next;
    },
  };
}

const call = (name, args = {}) => ({ name, arguments: args });
const output = (messages) => JSON.parse(messages.at(-1).content).output;

test("natural follow-ups book and cancel a previously reviewed stay", async () => {
  const { p } = setup();
  const ctx = { provider: p, chat: "1", start: (row) => p.settle(row.id) };
  const ask = (state, text, ...responses) => turn(model(...responses), state, text, ctx);
  const hello = await ask({ messages: [] }, "Hi", { response: "Hello!" });
  const quote = await ask(hello, "Compare stays and check my trips",
    { tool_calls: [call("bookings"), call("quote", JSON.stringify(stay)),
      call("quote", { ...stay, departure: "2099-01-04" })] },
    (messages) => {
      assert.deepEqual(JSON.parse(messages.at(-3).content).output, []);
      assert.equal(output(messages)[0].departure, "2099-01-04");
      return { response: "Would you like the three-night Studio stay?" };
    });
  assert.deepEqual(await p.list(), []);
  const offer = quote.offers.findIndex((q) => q.unit === "Studio" && q.departure === "2099-01-04") + 1;
  const booked = await ask(quote, "Yes, let's do that",
    { tool_calls: [call("book", { offer })] },
    (messages) => {
      assert.equal(output(messages).status, "processing");
      return { tool_calls: [call("bookings")] };
    },
    (messages) => {
      assert.equal(output(messages)[0].status, "confirmed");
      return { response: "Your Studio is confirmed." };
    });
  assert.equal((await p.list())[0].departure, "2099-01-04");
  const preview = await ask(booked, "I need to cancel",
    { tool_calls: [call("bookings")] }, { response: "Cancel your Studio stay?" });
  assert.equal((await p.list())[0].status, "confirmed");
  const cancelled = await ask(preview, "Yes, cancel that one",
    { tool_calls: [call("cancel", { booking: 1 })] },
    (messages) => {
      assert.equal(output(messages).status, "cancelled");
      return { response: "I've cancelled your stay." };
    });
  assert.equal(cancelled.messages.at(-1).content, "I've cancelled your stay.");
  assert.equal((await p.list())[0].status, "cancelled");
});

test("a model cannot create a quote and accept it in the same turn", async () => {
  const { p } = setup();
  const ai = model({ tool_calls: [call("quote", stay), call("book", { offer: 1 })] },
    (messages) => {
      assert.ok(output(messages).error);
      return { response: "Would you like to proceed?" };
    });
  await turn(ai, { messages: [] }, "Check availability", { provider: p, chat: "1", start: assert.fail });
  assert.deepEqual(await p.list(), []);
});

test("quote details remain visible even when the model omits names and prices", async () => {
  const { p } = setup();
  const ai = model({ tool_calls: [call("quote", stay)] }, { response: "Which would you prefer?" });
  const state = await turn(ai, { messages: [] }, "Two nights", {
    provider: p, chat: "1", start: assert.fail,
  });
  const reply = state.messages.at(-1).content;
  assert.match(reply, /Studio · 2099-01-01 to 2099-01-03 · 2 guest\(s\) · ZAR 1900\.00 total/);
  assert.match(reply, /Cottage .*ZAR 3200\.00 total/);
  assert.match(reply, /Lodge .*ZAR 5800\.00 total/);
});

test("debug events distinguish invalid model arguments from provider results", async () => {
  const { p } = setup();
  const events = [];
  const debug = logger({ turn: "example" }, (line) => events.push(JSON.parse(line)));
  const ai = model(
    { tool_calls: [call("quote", { ...stay, party: "2" })] },
    { tool_calls: [call("quote", stay)] },
    { response: "Here are the options." },
  );
  const state = await turn(ai, { messages: [] }, "Two guests", { provider: p, chat: "1", debug });
  const calls = events.filter((e) => e.event === "tool.call");
  const results = events.filter((e) => e.event === "tool.result");
  assert.equal(calls[0].arguments.party, "2");
  assert.equal(results[0].output.error, "party must be a positive integer");
  assert.equal(results[1].round, 1);
  assert.equal(results[1].output[0].unit, "Studio");
  assert.ok(events.every((e) => e.turn === "example"));
  assert.doesNotMatch(JSON.stringify(state), /tool.call|positive integer/);
});

test("debug logs mask approval links and session fields", () => {
  const debug = logger({}, (line) => assert.doesNotMatch(line, /secret/));
  debug("example", { session: "secret", output: [{ review: "/review/secret" }], response: "See /review/secret" });
});
