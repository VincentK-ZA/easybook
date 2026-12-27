import { replyToGuest } from "./booking-agent.ts";

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== "/chat") {
      return new Response(null, { status: 404 });
    }
    if (request.method !== "POST") {
      return new Response(null, { status: 405, headers: { Allow: "POST" } });
    }

    const message = (await request.text()).trim();
    if (!message || message.length > 2000) {
      return new Response("Enter a message of up to 2,000 characters.", { status: 400 });
    }

    try {
      return new Response(await replyToGuest(env.AI, message));
    } catch {
      return new Response("EasyBook couldn't reply. Please try again.", { status: 502 });
    }
  },
} satisfies ExportedHandler<{ AI: Ai }>;
