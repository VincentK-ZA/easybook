// Run against an isolated local dev server. This creates real demo bookings.
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";

const base = new URL(process.argv[2] ?? "http://localhost:5173");
assert(["localhost", "127.0.0.1"].includes(base.hostname));
const guest = crypto.randomUUID();
const day = Math.floor(Math.random() * 20000);
const date = (offset) =>
  new Date(Date.UTC(2040, 0, day + offset)).toISOString().slice(0, 10);
const stay = {
  unitId: "cottage",
  guests: 3,
  checkIn: date(1),
  checkOut: date(2),
};

async function api(
  path,
  body,
  status = body ? 202 : 200,
  key = crypto.randomUUID(),
  user = guest,
) {
  const res = await fetch(new URL(path, base), {
    method: body ? "POST" : "GET",
    headers: {
      Cookie: "easybook_guest=" + user,
      "Content-Type": "application/json",
      "Idempotency-Key": key,
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  assert.equal(res.status, status, path + " " + text);
  return JSON.parse(text);
}

async function wait(id, status) {
  for (let n = 0; n < 50; n++) {
    const row = await api("/bookings/" + id);
    if (row.status === status) return row;
    await sleep(150);
  }
  assert.fail("Expected " + id + " to be " + status);
}
const decision = (id, decision, status) =>
  api("/host/bookings/" + id + "/decision", { decision }, status);
await api("/bookings", { ...stay, guests: 0 }, 400);
const key = crypto.randomUUID();
const { id } = await api("/bookings", stay, 202, key);
await wait(id, "pending");
assert.equal((await api("/bookings", stay, 202, key)).id, id);
await api("/bookings", { ...stay, guests: 1 }, 400, key);
assert.equal((await api("/host/bookings"))[0].id, id);
await api("/bookings/" + id, undefined, 404, undefined, crypto.randomUUID());
await api(
  "/host/bookings/" + id + "/decision",
  { decision: "approve" },
  409,
  undefined,
  crypto.randomUUID(),
);
await wait((await api("/bookings", stay)).id, "unavailable");
await decision(id, "decline");
await wait(id, "declined");
await decision(id, "approve", 409);

const pair = await Promise.all([
  api("/bookings", stay),
  api("/bookings", stay),
]);
let winner;
for (let i = 0; i < 50 && !winner; i++) {
  [winner] = await api("/host/bookings");
  if (!winner) await sleep(150);
}
assert(winner);
await wait(pair.find((row) => row.id !== winner.id).id, "unavailable");
await decision(winner.id, "approve");
await wait(winner.id, "confirmed");
await decision(winner.id, "approve", 409);
await wait((await api("/bookings", stay)).id, "unavailable");
const next = { ...stay, checkIn: date(2), checkOut: date(3) };
const adjacent = await wait((await api("/bookings", next)).id, "pending");
console.log(
  "Passed validation, retries, guest isolation, contention, decline, approval and adjacent stays.",
);
if (process.argv.includes("--expiry")) {
  await sleep(Math.max(0, adjacent.expiresAt * 1000 - Date.now() + 500));
  await wait(adjacent.id, "expired");
  await decision(adjacent.id, "approve", 409);
  const replacement = await wait((await api("/bookings", next)).id, "pending");
  await decision(replacement.id, "decline");
  console.log("Passed expiry, late decision and release.");
} else await decision(adjacent.id, "decline");
