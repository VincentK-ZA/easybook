import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import {
  webhook,
  bookingUpdate,
  sendReply,
  telegramAnswer,
} from "./telegram.ts";

import type { Booking } from "./booking.ts";
import type { Env } from "./booking-agent.ts";

const env = { TELEGRAM_BOT_TOKEN: "fake" } as Env;
const secret = createHash("sha256")
  .update(env.TELEGRAM_BOT_TOKEN!)
  .digest("hex");
const from = { id: 42, is_bot: false };
const chat = { id: 42, type: "private" };
const message = { from, chat, text: "Any cottages?" };
function post(data: object, ctx: object, key = secret) {
  return webhook(
    new Request("https://example.com/telegram", {
      method: "POST",
      headers: { "X-Telegram-Bot-Api-Secret-Token": key },
      body: JSON.stringify({ update_id: 7, ...data }),
    }),
    env,
    ctx as ExecutionContext,
  );
}

test("only authenticated private messages reach the guest's agent", async () => {
  assert.equal((await post({ message }, {}, "wrong")).status, 403);
  await post({ message: { ...message, chat: { ...chat, type: "group" } } }, {});
  await post({ message: { ...message, from: { ...from, id: 43 } } }, {});
  const calls: unknown[] = [];
  await post(
    { message },
    {
      exports: {
        BookingAgent: {
          getByName: (name: string) => ({
            telegramMessage: (...args: unknown[]) =>
              calls.push([name, ...args]),
          }),
        },
      },
    },
  );
  assert.deepEqual(calls, [["telegram-42", 7, message.text]]);
});

test("buttons scope decisions to the guest and only accepted decisions wake the workflow", async (t) => {
  const sent: {
    text: string;
    reply_markup?: { inline_keyboard: { callback_data: string }[][] };
  }[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (_: unknown, opts: { body: string }) => {
      sent.push(JSON.parse(opts.body));
      return new Response("{}");
    },
  );
  const id = "a".repeat(32);
  const row: Booking = {
    unitId: "studio",
    expiresAt: null,
    id,
    status: "pending",
    name: "Studio",
    checkIn: "2027-01-10",
    checkOut: "2027-01-11",
    guests: 1,
  };
  await bookingUpdate(env, "42", row);
  const [approve, decline] = sent[0].reply_markup!.inline_keyboard[0];
  const events: unknown[] = [];
  const decisions: unknown[] = [];
  const ctx = {
    exports: {
      BookingCalendar: {
        getByName: () => ({
          decide: (...args: unknown[]) => {
            decisions.push(args);
            return decisions.length === 1;
          },
        }),
      },
      BookingWorkflow: {
        get: (key: string) => ({
          sendEvent: (event: unknown) => events.push([key, event]),
        }),
      },
    },
  };
  for (const button of [approve, decline]) {
    await post(
      {
        callback_query: {
          from,
          id: "query",
          message: { chat },
          data: button.callback_data,
        },
      },
      ctx,
    );
  }
  assert.deepEqual(decisions, [
    ["telegram-42", id, "approve"],
    ["telegram-42", id, "decline"],
  ]);
  assert.deepEqual(events, [[id, { type: "host-decision", payload: { id } }]]);
  await bookingUpdate(env, "42", { ...row, status: "confirmed" });
  assert.match(sent.at(-1)!.text, /confirmed/);
  assert.equal(sent.at(-1)!.reply_markup, undefined);
});

test("Telegram formats inline Markdown and retries rejected formatting", async (t) => {
  const sent: unknown[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (_: unknown, opts: { body: string }) => {
      sent.push(JSON.parse(opts.body));
      return new Response("{}", { status: sent.length === 1 ? 400 : 200 });
    },
  );
  const answer = "**Studio** (2 guests)\n_2027-01-10_!";
  await sendReply(env, "42", answer);
  assert.deepEqual(sent, [
    {
      chat_id: "42",
      parse_mode: "MarkdownV2",
      text: "*Studio* \\(2 guests\\)\n_2027\\-01\\-10_\\!",
    },
    { chat_id: "42", text: answer },
  ]);
});

test("/new resets context without sending the command to the model", async () => {
  let history = ["old message"];
  const answer = (text: string) =>
    telegramAnswer(
      text,
      async () => {
        history = [];
      },
      async () => history.join(" "),
    );
  assert.match(await answer("/start"), /\/new/);
  assert.equal(await answer("hello"), "old message");
  assert.match(await answer("/new"), /bookings are unchanged/);
  assert.equal(await answer("hello"), "");
});
