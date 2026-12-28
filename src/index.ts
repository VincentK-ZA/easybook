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

export default {
  async fetch(request, _env, ctx) {
    const { pathname: path, searchParams } = new URL(request.url);
    const chat = /^\/chat\/([0-9a-f-]{36})(\/get-messages)?$/.exec(path);
    if (
      chat &&
      request.method === "GET" &&
      (chat[2] || request.headers.get("Upgrade") === "websocket")
    ) {
      const guest = searchParams.get("guest");
      if (!guest || !/^[0-9a-f-]{36}$/.test(guest))
        return new Response("Invalid guest", { status: 400 });
      return ctx.exports.BookingAgent.getByName(`${guest}:${chat[1]}`).fetch(
        request,
      );
    }

    if (request.method !== "POST" || path !== "/chat")
      return new Response("Not found", { status: 404 });

    const message = (await request.text()).trim();
    if (!message) return new Response("Enter a message", { status: 400 });

    const agent = ctx.exports.BookingAgent.getByName(crypto.randomUUID());
    return new Response(await agent.reply(message));
  },
} satisfies ExportedHandler<Env>;
