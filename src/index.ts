import { z } from "zod";
import type { Env } from "./booking-agent.ts";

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

export default {
  fetch(request, _env, ctx) {
    if (request.method === "POST" && new URL(request.url).pathname === "/chats")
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
