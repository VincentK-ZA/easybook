import { Agent, getAgentByName } from "agents";
import { nextTurn, type Message } from "./booking-agent.ts";
import { routeChat } from "./router.ts";

type Env = { AI: Ai };

declare global {
  namespace Cloudflare {
    interface GlobalProps {
      mainModule: typeof import("./index.ts");
      durableNamespaces: "Conversation";
    }
  }
}

export class Conversation extends Agent<Env, Message[]> {
  initialState: Message[] = [];
  private busy = false;

  async respond(message: string): Promise<string> {
    if (this.busy) throw Error("Reply in progress");
    this.busy = true;
    try {
      const messages = await nextTurn(this.env.AI, this.state, message);
      this.setState(messages);
      return messages[messages.length - 1].content;
    } finally {
      this.busy = false;
    }
  }
}

export default {
  fetch(request, _env, ctx) {
    return routeChat(request, async (token, message) => {
      const agent = await getAgentByName(ctx.exports.Conversation, `demo:${token}`);
      return agent.respond(message);
    });
  },
} satisfies ExportedHandler<Env>;
