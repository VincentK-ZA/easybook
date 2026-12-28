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
    const path = new URL(request.url).pathname;
    const chat = /^\/chat\/([0-9a-f-]{36})$/.exec(path);
    if (chat && request.headers.get("Upgrade") === "websocket") {
      return ctx.exports.BookingAgent.getByName(chat[1]).fetch(request);
    }

    if (request.method !== "POST" || path !== "/chat")
      return new Response("Not found", { status: 404 });

    const message = (await request.text()).trim();
    if (!message) return new Response("Enter a message", { status: 400 });

    const agent = ctx.exports.BookingAgent.getByName(crypto.randomUUID());
    return new Response(await agent.reply(message));
  },
} satisfies ExportedHandler<Env>;
