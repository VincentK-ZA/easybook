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

test("only explicit chat commands commit the displayed quote and cancellation", async () => {
  const { p } = setup();
  const ctx = { provider: p, chat: "1", start: (row) => p.settle(row.id) };
  const call = (name, args) => ({ run: async () => ({ tool_calls: [{ name, arguments: args }] }) });
  const offer = await turn(call("quote", stay), { messages: [] }, "price?", ctx);
  assert.deepEqual(await p.list(), []);
  const booked = await turn(null, offer, "Book Studio", ctx);
  const [row] = await p.list();
  assert.equal(row.status, "confirmed");
  const cancel = await turn(call("cancel", { reference: row.id }), booked, "cancel", ctx);
  assert.equal((await p.list())[0].status, "confirmed");
  await turn(null, cancel, "Confirm cancellation", ctx);
  assert.equal((await p.list())[0].status, "cancelled");
});
