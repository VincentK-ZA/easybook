import { getAgentByName } from "agents";
import type { Env } from "./booking-agent.ts";

export { BookingAgent } from "./booking-agent.ts";

declare global {
  namespace Cloudflare {
    interface GlobalProps {
      mainModule: typeof import("./index.ts");
      durableNamespaces: "BookingAgent";
    }
  }
}

export default {
  async fetch(request, _env, ctx) {
    if (request.method !== "POST" || new URL(request.url).pathname !== "/chat")
      return new Response("Not found", { status: 404 });

    const message = (await request.text()).trim();
    if (!message) return new Response("Enter a message", { status: 400 });

    const agent = await getAgentByName(ctx.exports.BookingAgent, crypto.randomUUID());
    return new Response(await agent.reply(message));
  },
} satisfies ExportedHandler<Env>;
