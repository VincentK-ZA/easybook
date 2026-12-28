import { Agent } from "agents";
import { ThinkHarness } from "agents/harness/think";
import { createAI } from "agents/models/ai-sdk";

export type Env = { AI: Ai };

export class BookingAgent extends Agent<Env> {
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
