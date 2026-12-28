import { Agent, getAgentByName } from "agents";
import { ThinkHarness } from "agents/harness/think";
import { createAI } from "agents/models/ai-sdk";

type Env = { AI: Ai };

declare global {
  namespace Cloudflare {
    interface GlobalProps {
      mainModule: typeof import("./index.ts");
      durableNamespaces: "Conversation";
    }
  }
}

export class Conversation extends Agent<Env> {
  private harness = new ThinkHarness({
    model: createAI({ binding: this.env.AI })("@cf/meta/llama-3.3-70b-instruct-fp8-fast"),
    system: "Reply briefly. If the user says foo, reply with just bar.",
  });

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.lifecycle.use(this.harness);
  }

  async reply(message: string) {
    const result = await this.harness.prompt(message);
    if (result.status !== "done") throw new Error(result.reason);
    const answer = result.messages.at(-1);
    if (answer?.role !== "assistant") throw new Error("Missing assistant reply");
    return answer.parts.filter((part) => part.type === "text").map((part) => part.text).join("");
  }
}

export default {
  async fetch(request, _env, ctx) {
    if (request.method !== "POST" || new URL(request.url).pathname !== "/chat")
      return new Response("Not found", { status: 404 });

    const message = (await request.text()).trim();
    if (!message) return new Response("Enter a message", { status: 400 });

    const agent = await getAgentByName(ctx.exports.Conversation, crypto.randomUUID());
    return new Response(await agent.reply(message));
  },
} satisfies ExportedHandler<Env>;
