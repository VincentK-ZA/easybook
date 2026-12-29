import { telegram } from "./telegram.ts";
import { DurableObject } from "cloudflare:workers";
import { Lifecycle } from "agents/lifecycle";
import { WebSockets } from "agents/websockets";
import { ThinkChat, ThinkHarness } from "agents/harness/think";
import { createAI } from "agents/models/ai-sdk";
import { buildSystemPrompt } from "./system-prompt.ts";
import { bookingTools } from "./tools/index.ts";

export type Env = { AI: Ai; TELEGRAM_BOT_TOKEN?: string };

export class BookingAgent extends DurableObject<Env> {
  private harness = new ThinkHarness({
    model: createAI({ binding: this.env.AI })("openai/gpt-6-luna"),
    system: buildSystemPrompt(
      this.ctx.id.name?.startsWith("telegram-") ? "telegram" : "web",
    ),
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

  // Serialize turns and reuse the answer if Telegram retries a failed delivery.
  private turns = Promise.resolve();
  telegramMessage(updateId: number, text: string) {
    const turn = this.turns.then(async () => {
      const key = "telegram:" + updateId;
      const cached = await this.ctx.storage.get<string>(key);
      if (cached === "") return;
      const answer =
        cached ??
        (text === "/start"
          ? "Welcome to Easybook! Tell me your dates and guest count. You can also ask what units are available."
          : await this.reply(text));
      await this.ctx.storage.put(key, answer);
      await telegram(this.env, "sendMessage", {
        chat_id: this.ctx.id.name!.slice("telegram-".length),
        text: Array.from(answer || "Please try again.")
          .slice(0, 4096)
          .join(""),
      });
      await this.ctx.storage.put(key, "");
    });
    this.turns = turn.catch(() => {});
    return turn;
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
