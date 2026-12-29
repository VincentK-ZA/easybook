import type { UIMessage } from "ai";
import { telegram } from "./telegram.ts";
import { DurableObject } from "cloudflare:workers";
import { Lifecycle } from "agents/lifecycle";
import { WebSockets } from "agents/websockets";
import { ThinkChat, ThinkHarness } from "agents/harness/think";
import { createAI } from "agents/models/ai-sdk";
import { buildSystemPrompt } from "./system-prompt.ts";
import { bookingTools } from "./tools/index.ts";

export type Env = { AI: Ai; TELEGRAM_BOT_TOKEN?: string };

function messageText(message: UIMessage) {
  return message.parts
    .filter((part) => part.type === "text")
    .map((part) => part.text)
    .join("");
}

export class BookingAgent extends DurableObject<Env> {
  private log(event: string, operationId: string, fields: object = {}) {
    const name = this.ctx.id.name!;
    const channel = name.startsWith("telegram-")
      ? "telegram"
      : name.includes(":")
        ? "web"
        : "api";
    console.log({ event, channel, operationId, ...fields });
  }

  private harness = new ThinkHarness({
    model: createAI({ binding: this.env.AI })("openai/gpt-6-luna"),
    system: buildSystemPrompt(
      this.ctx.id.name?.startsWith("telegram-") ? "telegram" : "web",
    ),
    tools: bookingTools(this.ctx, this.ctx.id.name!),
    hooks: {
      beforeTurn: ({ operationId, step, system, messages }) => {
        if (step === 0) {
          const last = messages.at(-1);
          if (last?.role === "user") {
            this.log("chat.message", operationId, {
              ...(import.meta.env.DEV && { text: messageText(last) }),
            });
          } else {
            this.log("chat.continue", operationId);
          }
        }
        const id = /^booking-([a-f0-9]{32})$/.exec(operationId)?.[1];
        if (!id) return;
        return {
          system: `${system}\nThe workflow for booking ${id} finished. Briefly update the guest on its current status.`,
          activeTools: ["listBookings"],
          toolChoice:
            step === 0 ? { type: "tool", toolName: "listBookings" } : "none",
        };
      },
      beforeToolCall: ({ operationId, toolName, toolCallId, input }) => {
        this.log("tool.call", operationId, {
          toolName,
          toolCallId,
          ...(import.meta.env.DEV && { input }),
        });
      },
      afterToolCall: (call) => {
        this.log("tool.result", call.operationId, {
          toolName: call.toolName,
          toolCallId: call.toolCallId,
          ok: call.ok,
          ...(import.meta.env.DEV &&
            (call.ok ? { output: call.output } : { error: call.errorText })),
        });
      },
      onTurnEnd: ({ operationId, status, message }) => {
        this.log(
          status === "done" ? "chat.reply" : "chat.unanswered",
          operationId,
          {
            ...(import.meta.env.DEV &&
              message && { text: messageText(message) }),
          },
        );
      },
      onError: (error, { operationId }) => {
        this.log("chat.error", operationId, {
          error: error instanceof Error ? error.name : "UnknownError",
        });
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
    return messageText(answer);
  }
}
