import { logger } from "../src/debug.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { database } from "./database.mjs";
import { provider } from "../src/provider.ts";
import { begin, bookingTools, history } from "../src/booking-agent.ts";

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

test("debug logs mask approval links and session fields", () => {
  const debug = logger({}, (line) => assert.doesNotMatch(line, /secret/));
  debug("example", { session: "secret", output: [{ review: "/review/secret" }], response: "See /review/secret" });
});

function session(p) {
  const owner = { business: "demo", guest: "a", chat: "1" };
  let state = {};
  const tools = bookingTools({
    provider: p, read: () => state, save: (next) => { state = next; },
    start: (r) => p.settle(r.id),
  });
  return {
    next() { state = begin(state, owner); },
    async call(name, input) {
      const tool = tools[name];
      return tool.execute(tool.inputSchema.parse(input));
    },
  };
}

test("only a prior offer or reviewed stay can be booked or cancelled", async () => {
  const { p } = setup();
  const s = session(p);
  s.next();
  const quote = await s.call("quote", { ...stay, party: "2" });
  assert.equal(quote.options.length, 3);
  assert.deepEqual(await s.call("quote", stay), quote);
  assert.ok((await s.call("book", { offer: "1" })).error);
  assert.deepEqual(await p.list(), []);
  s.next();
  await s.call("book", { offer: "1" });
  const [row] = await s.call("bookings", {});
  assert.equal(row.status, "confirmed");
  assert.ok((await s.call("cancel", { booking: "1" })).error);
  s.next();
  assert.equal((await s.call("cancel", { booking: "1" })).status, "cancelled");
});

test("tool schemas reject malformed counts and support multiple distinct quotes", async () => {
  const { p } = setup();
  const s = session(p);
  s.next();
  for (const party of ["2.5", true, "0", "2e1", "9007199254740992"])
    await assert.rejects(s.call("quote", { ...stay, party }));
  await s.call("quote", stay);
  const other = await s.call("quote", { ...stay, departure: "2099-01-04" });
  s.next();
  const booked = await s.call("book", { offer: other.options[0].offer });
  assert.equal(booked.departure, "2099-01-04");
});

test("failed and empty quotes suppress invented availability in the browser", () => {
  for (const output of [{ error: "invalid dates" }, { options: [] }]) {
    const chat = history([{ role: "assistant", parts: [
      { type: "tool-quote", state: "output-available", output },
      { type: "text", text: "Luxury Room: R 9,500" },
    ] }]);
    assert.doesNotMatch(chat[0].content, /Luxury/);
    assert.match(chat[0].content, /check|No units/);
  }
});
