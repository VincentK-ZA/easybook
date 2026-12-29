import MarkdownIt from "markdown-it";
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

const markdown = new MarkdownIt().disable("image");

function escapeMarkdown(text: string) {
  return text.replace(/[\\_*[\]()~`>#+\-=|{}.!]/g, "\\$&");
}

export async function telegramAnswer(
  text: string,
  reset: () => Promise<void>,
  reply: () => Promise<string>,
) {
  switch (text.trim()) {
    case "/new":
      await reset();
      return "Started a fresh conversation. Your bookings are unchanged. What dates are you looking at?";
    case "/start":
      return "Welcome to **Easybook**! Tell me your dates and guest count. You can also ask what units are available. Send /new to start a fresh conversation.";
    default:
      return reply();
  }
}

export function sendReply(env: Env, chatId: string, answer: string) {
  const plain = Array.from(answer || "Please try again.")
    .slice(0, 4096)
    .join("");
  const tokens = markdown.parseInline(plain, {})[0].children ?? [];
  const links: string[] = [];
  const text = tokens
    .map((token) => {
      switch (token.type) {
        case "strong_open":
        case "strong_close":
          return "*";
        case "em_open":
        case "em_close":
          return "_";
        case "s_open":
        case "s_close":
          return "~";
        case "softbreak":
        case "hardbreak":
          return "\n";
        case "code_inline":
          return "`" + token.content.replace(/[\\`]/g, "\\$&") + "`";
        case "link_open":
          links.push(
            String(token.attrGet("href") ?? "").replace(/[\\)]/g, "\\$&"),
          );
          return "[";
        case "link_close":
          return "](" + links.pop() + ")";
        default:
          return escapeMarkdown(token.content);
      }
    })
    .join("");
  return telegram(
    env,
    "sendMessage",
    { chat_id: chatId, text, parse_mode: "MarkdownV2" },
    plain,
  );
}

async function telegram(
  env: Env,
  method: "sendMessage" | "answerCallbackQuery",
  body: object,
  plain?: string,
): Promise<void> {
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
  if (response.status === 400 && plain) {
    const { parse_mode, ...rest } = body as { parse_mode: string };
    return telegram(env, method, { ...rest, text: plain });
  }
  if (!response.ok)
    throw new Error(`Telegram ${method} failed (${response.status})`);
}

export function bookingUpdate(env: Env, chatId: string, row: Booking) {
  const pending = row.status === "pending";
  const details = ` · ${row.checkIn} to ${row.checkOut} · ${row.guests} guest(s)\nBooking `;
  const note = pending
    ? "\nDemo host review — decide within five minutes."
    : "";
  const plain = `${row.name}${details}${row.id} is ${row.status}.${note}`;
  return telegram(
    env,
    "sendMessage",
    {
      chat_id: chatId,
      parse_mode: "MarkdownV2",
      text: `*${escapeMarkdown(row.name)}*${escapeMarkdown(details)}\`${row.id}\` is *${row.status}*${escapeMarkdown("." + note)}`,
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
    },
    plain,
  );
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
