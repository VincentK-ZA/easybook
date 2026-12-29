import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import {
  webhook,
  bookingUpdate,
  sendReply,
  telegramAnswer,
} from "../src/telegram.ts";

const env = { TELEGRAM_BOT_TOKEN: "fake" };
const secret = createHash("sha256")
  .update(env.TELEGRAM_BOT_TOKEN)
  .digest("hex");
const from = { id: 42, is_bot: false };
const chat = { id: 42, type: "private" };
const message = { from, chat, text: "Any cottages?" };
function post(data, ctx, key = secret) {
  return webhook(
    new Request("https://example.com/telegram", {
      method: "POST",
      headers: { "X-Telegram-Bot-Api-Secret-Token": key },
      body: JSON.stringify({ update_id: 7, ...data }),
    }),
    env,
    ctx,
  );
}

test("only authenticated private messages reach the guest's agent", async () => {
  assert.equal((await post({ message }, {}, "wrong")).status, 403);
  await post({ message: { ...message, chat: { ...chat, type: "group" } } }, {});
  await post({ message: { ...message, from: { ...from, id: 43 } } }, {});
  const calls = [];
  await post(
    { message },
    {
      exports: {
        BookingAgent: {
          getByName: (name) => ({
            telegramMessage: (...args) => calls.push([name, ...args]),
          }),
        },
      },
    },
  );
  assert.deepEqual(calls, [["telegram-42", 7, message.text]]);
});

test("buttons scope decisions to the guest and only accepted decisions wake the workflow", async (t) => {
  const sent = [];
  t.mock.method(globalThis, "fetch", async (_, opts) => {
    sent.push(JSON.parse(opts.body));
    return new Response("{}");
  });
  const id = "a".repeat(32);
  const row = {
    id,
    status: "pending",
    name: "Studio",
    checkIn: "2027-01-10",
    checkOut: "2027-01-11",
    guests: 1,
  };
  await bookingUpdate(env, "42", row);
  const [approve, decline] = sent[0].reply_markup.inline_keyboard[0];
  const events = [];
  const decisions = [];
  const ctx = {
    exports: {
      BookingCalendar: {
        getByName: () => ({
          decide: (...args) => {
            decisions.push(args);
            return decisions.length === 1;
          },
        }),
      },
      BookingWorkflow: {
        get: (key) => ({ sendEvent: (event) => events.push([key, event]) }),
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
  assert.match(sent.at(-1).text, /confirmed/);
  assert.equal(sent.at(-1).reply_markup, undefined);
});

test("Telegram formats inline Markdown and retries rejected formatting", async (t) => {
  const sent = [];
  t.mock.method(globalThis, "fetch", async (_, opts) => {
    sent.push(JSON.parse(opts.body));
    return new Response("{}", { status: sent.length === 1 ? 400 : 200 });
  });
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
  const answer = (text) =>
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
