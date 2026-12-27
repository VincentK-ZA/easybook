import { logger, failure } from "./debug.ts";
import { Agent, getAgentByName } from "agents";
import { WorkflowEntrypoint, type WorkflowEvent, type WorkflowStep } from "cloudflare:workers";
import { ThinkHarness } from "agents/harness/think";
import { createAI } from "agents/models/ai-sdk";
import { begin, bookingTools, history, instructions, terms, type State } from "./booking-agent.ts";
import { provider, type Owner, type Reservation } from "./provider.ts";
import { routeChat } from "./router.ts";

type Env = { AI: Ai; DB: D1Database };
type Attempt = Owner & { id: string; approval: string | null };

declare global {
  interface ImportMeta {
    readonly env: { readonly DEV: boolean };
  }
  namespace Cloudflare {
    interface GlobalProps {
      mainModule: typeof import("./index.ts");
      durableNamespaces: "Conversation";
    }
  }
}

export class Reserve extends WorkflowEntrypoint<Env, Attempt> {
  async run({ payload }: WorkflowEvent<Attempt>, step: WorkflowStep) {
    const { id, approval } = payload;
    const debug = import.meta.env.DEV ? logger({ chat: payload.chat, reservation: id }) : undefined;
    debug?.("workflow.start", { needsApproval: Boolean(approval) });
    if (approval) {
      await step.waitForEvent("Manager approval", { type: "approve", timeout: "30 days" });
      debug?.("workflow.approved");
      await step.do("Accept exact offer", async () => {
        await this.env.DB.prepare(
          `UPDATE reservations SET status='processing'
          WHERE id=? AND approval=? AND status='pending_approval'`,
        )
          .bind(id, approval)
          .run();
      });
    }
    await step.do("Secure unit", async () => {
      try {
        const status = await provider(this.env.DB, payload).settle(id);
        debug?.("workflow.settled", { status });
      } catch (error) {
        debug?.("workflow.error", failure(error));
        throw error;
      }
    });
  }
}

export class Conversation extends Agent<Env, State> {
  initialState: State = {};
  private busy = false;
  private debug = import.meta.env.DEV ? logger({}) : undefined;
  private harness = new ThinkHarness({
    model: createAI({ binding: this.env.AI })("@cf/meta/llama-3.3-70b-instruct-fp8-fast"),
    system: () => instructions(this.state),
    maxSteps: 6,
    tools: () => {
      const owner = this.state.owner!;
      return bookingTools({
        provider: provider(this.env.DB, owner),
        read: () => this.state,
        save: (state) => this.setState(state),
        start: async ({ id, approval }) => {
          this.debug?.("workflow.submit", { reservation: id });
          await this.ctx.exports.Reserve.createBatch([{ id, params: { ...owner, id, approval } }]);
        },
      });
    },
    hooks: {
      beforeTurn: async ({ step, operationId, modelMessages }) => {
        this.debug?.("model.start", { turn: operationId, round: step });
        const legacy = this.state.messages ?? [];
        return {
          maxOutputTokens: 600,
          ...(legacy.length ? { messages: [...legacy, ...await modelMessages()] } : {}),
        };
      },
      onStepFinish: ({ step, operationId, message, finishReason }) => {
        this.debug?.("model.result", {
          turn: operationId, round: step, finishReason,
          calls: message.parts.filter((p) => p.type.startsWith("tool-") || p.type === "dynamic-tool").length,
          response: message.parts.filter((p) => p.type === "text").map((p) => p.text).join(""),
        });
      },
      beforeToolCall: ({ toolName, input, operationId, toolCallId }) => {
        this.debug?.("tool.call", { turn: operationId, toolCallId, name: toolName, arguments: input });
      },
      afterToolCall: (call) => {
        this.debug?.("tool.result", {
          turn: call.operationId, toolCallId: call.toolCallId, name: call.toolName,
          output: call.ok ? call.output : { error: call.errorText },
        });
      },
    },
  });

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.lifecycle.use(this.harness);
  }

  async history() {
    return [...(this.state.messages ?? []), ...history(await this.harness.session().messages())];
  }

  async respond(owner: Owner, message: string): Promise<string> {
    if (this.busy) throw Error("Reply in progress");
    this.busy = true;
    const turn = crypto.randomUUID();
    this.debug = import.meta.env.DEV ? logger({ chat: owner.chat, turn }) : undefined;
    try {
      if ((await this.harness.pending()).length) throw Error("Reply in progress");
      this.setState(begin(this.state, owner));
      this.debug?.("turn.start", { message });
      const result = await this.harness.prompt(message, { operationId: turn });
      const reply = history(result.messages).at(-1);
      if (result.status !== "done" || reply?.role !== "assistant")
        throw Error(result.status === "done" ? "Empty reply" : result.reason);
      this.debug?.("turn.complete");
      return reply.content;
    } catch (error) {
      this.debug?.("turn.error", failure(error));
      throw error;
    } finally {
      this.busy = false;
    }
  }
}

export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    if (path.startsWith("/review/")) {
      const row = await env.DB.prepare(
        "SELECT * FROM reservations WHERE business='demo' AND approval=?",
      )
        .bind(path.slice(8))
        .first<Reservation>();
      if (!row) return new Response(null, { status: 404 });
      if (row.status !== "pending_approval") return new Response("Already reviewed.");
      if (request.method === "POST") {
        const instance = await ctx.exports.Reserve.get(row.id);
        await instance.sendEvent({ type: "approve", payload: {} });
        return new Response("Approval submitted. Return to chat and send My bookings.");
      }
      return new Response(
        `<!doctype html><meta charset=utf-8><title>Demo back office</title>
        <h1>Demo back office</h1><p>${terms(row)}</p><form method=post><button>Approve this quote</button></form>`,
        {
          headers: {
            "Content-Type": "text/html",
            "Referrer-Policy": "no-referrer",
            "Cache-Control": "no-store",
          },
        },
      );
    }
    return routeChat(request, env.DB, async (owner, message) => {
      const agent = await getAgentByName(ctx.exports.Conversation, `demo:chat:${owner.chat}`);
      return message ? agent.respond(owner, message) : agent.history();
    }, import.meta.env.DEV ? logger({ method: request.method }) : undefined);
  },
} satisfies ExportedHandler<Env>;
