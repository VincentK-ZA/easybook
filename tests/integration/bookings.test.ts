import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import test from "node:test";
import { createServer } from "vite";
import type { Booking } from "../../src/booking.ts";

test("booking validation, retries, guest isolation and hold lifecycle", async (t) => {
  process.env.EASYBOOK_OFFLINE = "1";
  const server = await createServer({
    mode: "test",
    server: { host: "127.0.0.1", port: 0 },
  });
  t.after(() => server.close());
  await server.listen();
  const base = server.resolvedUrls?.local[0];
  assert(base);
  const guest = crypto.randomUUID();
  const stay = {
    unitId: "cottage",
    guests: 3,
    checkIn: "2099-01-01",
    checkOut: "2099-01-02",
  };

  async function api<T = Booking>(
    path: string,
    body?: object,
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
    return JSON.parse(text) as T;
  }

  async function wait(id: string, status: Booking["status"]) {
    for (let n = 0; n < 50; n++) {
      const row = await api("/bookings/" + id);
      if (row.status === status) return row;
      await sleep(150);
    }
    assert.fail("Expected " + id + " to be " + status);
  }
  const decision = (
    id: string,
    decision: "approve" | "decline",
    status?: number,
  ) => api("/host/bookings/" + id + "/decision", { decision }, status);
  await api("/bookings", { ...stay, guests: 0 }, 400);
  const key = crypto.randomUUID();
  const { id } = await api("/bookings", stay, 202, key);
  await wait(id, "pending");
  assert.equal((await api("/bookings", stay, 202, key)).id, id);
  await api("/bookings", { ...stay, guests: 1 }, 400, key);
  assert.equal((await api<Booking[]>("/host/bookings"))[0].id, id);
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
  let winner: Booking | undefined;
  for (let i = 0; i < 50 && !winner; i++) {
    [winner] = await api<Booking[]>("/host/bookings");
    if (!winner) await sleep(150);
  }
  assert(winner);
  const loser = pair.find((row) => row.id !== winner.id);
  assert(loser);
  await wait(loser.id, "unavailable");
  await decision(winner.id, "approve");
  await wait(winner.id, "confirmed");
  await decision(winner.id, "approve", 409);
  await wait((await api("/bookings", stay)).id, "unavailable");
  const next = { ...stay, checkIn: "2099-01-02", checkOut: "2099-01-03" };
  const adjacent = await wait((await api("/bookings", next)).id, "pending");
  console.log(
    "Passed validation, retries, guest isolation, contention, decline, approval and adjacent stays.",
  );
  if (process.argv.includes("--expiry")) {
    assert(adjacent.expiresAt);
    await sleep(Math.max(0, adjacent.expiresAt * 1000 - Date.now() + 500));
    await wait(adjacent.id, "expired");
    await decision(adjacent.id, "approve", 409);
    const replacement = await wait(
      (await api("/bookings", next)).id,
      "pending",
    );
    await decision(replacement.id, "decline");
    console.log("Passed expiry, late decision and release.");
  } else await decision(adjacent.id, "decline");
});
