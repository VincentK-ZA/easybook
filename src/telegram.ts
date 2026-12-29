import { z } from "zod";
import type { Env } from "./booking-agent.ts";
import type { Booking } from "./booking.ts";

const user = z.object({ id: z.int().positive(), is_bot: z.literal(false) });
const chat = z.object({ id: z.int().positive(), type: z.literal("private") });
const update = z.object({
  update_id: z.int().nonnegative(),
  message: z.object({ from: user, chat, text: z.string() }).optional(),
  callback_query: z
    .object({
      id: z.string(),
      from: user,
      message: z.object({ chat }),
      data: z.string().regex(/^(approve|decline):[a-f0-9]{32}$/),
    })
    .optional(),
});

export async function telegram(
  env: Env,
  method: "sendMessage" | "answerCallbackQuery",
  body: object,
) {
  const token = env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("Telegram is disabled");
  const response = await fetch(
    `https://api.telegram.org/bot${token}/${method}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    },
  ).catch(() => {
    throw new Error("Telegram connection failed");
  });
  if (!response.ok)
    throw new Error(`Telegram ${method} failed (${response.status})`);
}

export function bookingUpdate(env: Env, chatId: string, row: Booking) {
  const pending = row.status === "pending";
  return telegram(env, "sendMessage", {
    chat_id: chatId,
    text:
      `${row.name} · ${row.checkIn} to ${row.checkOut} · ${row.guests} guest(s)\nBooking ${row.id} is ${row.status}.` +
      (pending ? "\nDemo host review — decide within five minutes." : ""),
    reply_markup: pending
      ? {
          inline_keyboard: [
            [
              { text: "Approve", callback_data: "approve:" + row.id },
              { text: "Decline", callback_data: "decline:" + row.id },
            ],
          ],
        }
      : undefined,
  });
}

export async function webhook(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
) {
  if (!env.TELEGRAM_BOT_TOKEN) return new Response(null, { status: 404 });
  const secret = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(env.TELEGRAM_BOT_TOKEN),
  );
  const expected = Array.from(new Uint8Array(secret), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
  if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== expected)
    return new Response(null, { status: 403 });

  const event = update.safeParse(await request.json().catch(() => null)).data;
  const callback = event?.callback_query;
  const sender = callback ?? event?.message;
  const id = callback?.message.chat.id ?? event?.message?.chat.id;
  if (!event || !sender || !id || sender.from.id !== id) return new Response();

  const guest = "telegram-" + id;
  if (callback) {
    const [action, bookingId] = callback.data.split(":");
    const calendar = ctx.exports.BookingCalendar.getByName("easybook");
    const accepted = await calendar.decide(
      guest,
      bookingId,
      action === "approve" ? "approve" : "decline",
    );
    if (accepted) {
      const workflow = await ctx.exports.BookingWorkflow.get(bookingId);
      await workflow.sendEvent({
        type: "host-decision",
        payload: { id: bookingId },
      });
    }
    await telegram(env, "answerCallbackQuery", {
      callback_query_id: callback.id,
      text: accepted
        ? "Decision submitted"
        : "This request is no longer pending.",
    }).catch(() => console.warn("Could not acknowledge Telegram button"));
  } else if (event.message) {
    await ctx.exports.BookingAgent.getByName(guest).telegramMessage(
      event.update_id,
      event.message.text,
    );
  }
  return new Response();
}
