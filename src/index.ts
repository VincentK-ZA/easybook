import { email } from "./email.ts";
import { booking } from "./booking-calendar.ts";
import { requestBooking } from "./booking-workflow.ts";
import { z } from "zod";
import type { Env } from "./booking-agent.ts";

export { BookingWorkflow } from "./booking-workflow.ts";
export { BookingAgent } from "./booking-agent.ts";
export { BookingCalendar } from "./booking-calendar.ts";

declare global {
  namespace Cloudflare {
    interface GlobalProps {
      mainModule: typeof import("./index.ts");
      durableNamespaces: "BookingAgent" | "BookingCalendar";
    }
  }
}

const chat = new URLPattern({ pathname: "/chats/:id" });
const messages = new URLPattern({ pathname: "/chats/:id/messages" });

function guestId(headers: Headers) {
  const cookie = headers
    .get("Cookie")
    ?.split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith("easybook_guest="));
  return z.uuid().safeParse(cookie?.split("=")[1]).data;
}

async function sendOneShotMessage(request: Request, ctx: ExecutionContext) {
  const message = (await request.text()).trim();
  if (!message) return new Response("Enter a message", { status: 400 });

  const agent = ctx.exports.BookingAgent.getByName(crypto.randomUUID());
  return new Response(await agent.reply(message));
}

function connectChat(request: Request, ctx: ExecutionContext, id: string) {
  const guest = guestId(request.headers);
  if (!guest) return new Response("Invalid guest", { status: 400 });

  const agent = ctx.exports.BookingAgent.getByName(`${guest}:${id}`);
  return agent.fetch(request);
}

async function listMessages(
  request: Request,
  ctx: ExecutionContext,
  id: string,
) {
  const guest = guestId(request.headers);
  if (!guest) return new Response("Invalid guest", { status: 400 });

  const agent = ctx.exports.BookingAgent.getByName(`${guest}:${id}`);
  return Response.json(await agent.messages(), {
    headers: { "Cache-Control": "private, no-store" },
  });
}

function chatId(route: URLPattern, request: Request) {
  return z.uuid().safeParse(route.exec(request.url)?.pathname.groups.id).data;
}

async function bookings(request: Request, ctx: ExecutionContext, path: string) {
  const code = request.headers.get("X-Easybook-Review");
  const guest =
    path.startsWith("/host/") && code !== null
      ? /^[a-f0-9]{32}$/.test(code)
        ? "email-" + code
        : undefined
      : guestId(request.headers);
  if (!guest) return new Response("Invalid guest", { status: 400 });
  const calendar = ctx.exports.BookingCalendar.getByName("easybook");
  const json = (body: unknown, status = 200) =>
    Response.json(body, {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });
  if (request.method === "GET") {
    if (path === "/host/bookings") {
      const rows = await calendar.listBookings(guest);
      return json(rows.filter((row) => row.status === "pending"));
    }
    const id = /^\/bookings\/([a-f0-9]{32})$/.exec(path)?.[1];
    if (id) {
      const [row] = await calendar.listBookings(guest, id);
      if (row) return json(row);
    }
  }
  if (request.method === "POST") {
    const body = await request.json().catch(() => null);
    if (path === "/bookings") {
      const input = booking.safeParse(body);
      const key = request.headers.get("Idempotency-Key") ?? crypto.randomUUID();
      if (!input.success || !key || key.length > 128)
        return json({ error: "Invalid booking or key" }, 400);
      const result = await requestBooking(
        ctx,
        { guestId: guest },
        input.data,
        key,
      );
      return result.booking ? json(result.booking, 202) : json(result, 400);
    }
    const id = /^\/host\/bookings\/([a-f0-9]{32})\/decision$/.exec(path)?.[1];
    if (id) {
      const parsed = z
        .object({ decision: z.enum(["approve", "decline"]) })
        .safeParse(body);
      if (!parsed.success) return json({ error: "Invalid decision" }, 400);
      if (!(await calendar.decide(guest, id, parsed.data.decision)))
        return json({ error: "Booking no longer awaiting this decision" }, 409);
      const instance = await ctx.exports.BookingWorkflow.get(id);
      await instance.sendEvent({ type: "host-decision", payload: { id } });
      return json({ id }, 202);
    }
  }
  return json({ error: "Not found" }, 404);
}

export default {
  email,
  fetch(request, _env, ctx) {
    const path = new URL(request.url).pathname;
    if (path.startsWith("/bookings") || path.startsWith("/host/bookings"))
      return bookings(request, ctx, path);
    if (request.method === "POST" && path === "/chats")
      return sendOneShotMessage(request, ctx);

    if (request.method === "GET") {
      if (request.headers.get("Upgrade")?.toLowerCase() === "websocket") {
        const id = chatId(chat, request);
        if (id) return connectChat(request, ctx, id);
      } else {
        const id = chatId(messages, request);
        if (id) return listMessages(request, ctx, id);
      }
    }

    return new Response("Not found", { status: 404 });
  },
} satisfies ExportedHandler<Env>;
