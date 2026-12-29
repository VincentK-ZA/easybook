import { DurableObject } from "cloudflare:workers";
import { Lifecycle } from "agents/lifecycle";
import { WebSockets } from "agents/websockets";
import { ThinkChat, ThinkHarness } from "agents/harness/think";
import { createAI } from "agents/models/ai-sdk";
import { buildSystemPrompt } from "./system-prompt.ts";
import { bookingTools } from "./tools/index.ts";

export type Env = { AI: Ai };

export class BookingAgent extends DurableObject<Env> {
  private harness = new ThinkHarness({
    model: createAI({ binding: this.env.AI })("openai/gpt-6-luna"),
    system:
      buildSystemPrompt() +
      (this.ctx.id.name?.startsWith("email-")
        ? " Reply in plain text. The guest can paste the private code in the email footer into Host review. Ask them to reply for status updates."
        : ""),
    tools: bookingTools(this.ctx, this.ctx.id.name!),
    hooks: {
      beforeTurn: ({ operationId, step, system }) => {
        const id = /^booking-([a-f0-9]{32})$/.exec(operationId)?.[1];
        if (!id) return;
        return {
          system: `${system}\nThe workflow for booking ${id} finished. Check listBookings now and briefly update the guest about that booking using the fresh result.`,
          activeTools: ["listBookings"],
          toolChoice:
            step === 0 ? { type: "tool", toolName: "listBookings" } : "none",
        };
      },
    },
  });

  async notifyBooking(id: string) {
    await this.harness.session().continue({ operationId: "booking-" + id });
  }

  private webSockets = new WebSockets();
  private chat = new ThinkChat({
    harness: this.harness,
    webSockets: this.webSockets,
  });
  readonly lifecycle = Lifecycle.install(this)
    .use(this.harness)
    .use(this.webSockets)
    .use(this.chat);

  async messages() {
    return this.harness.session().messages();
  }

  async reply(message: string) {
    const result = await this.harness.prompt(message);
    if (result.status !== "done") throw new Error(result.reason);
    const answer = result.messages.at(-1);
    if (answer?.role !== "assistant")
      throw new Error("Missing assistant reply");
    return answer.parts
      .filter((part) => part.type === "text")
      .map((part) => part.text)
      .join("");
  }
}
