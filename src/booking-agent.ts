import { validStay, type Provider, type Quote, type Reservation, type Stay } from "./provider.ts";

export type Message = { role: "user" | "assistant"; content: string };
export type State = { messages: Message[]; offers?: Quote[]; cancel?: string };
type Context = { provider: Provider; start: (row: Reservation) => Promise<void>; chat: string };

function tool(
  name: string,
  description: string,
  properties: Record<string, { type: string; description: string }>,
) {
  return {
    type: "function",
    function: {
      name,
      description,
      parameters: { type: "object", properties, required: Object.keys(properties) },
    },
  };
}
const tools = [
  tool("quote", "Check availability and total prices for one unit", {
    arrival: { type: "string", description: "Check-in YYYY-MM-DD" },
    departure: { type: "string", description: "Checkout YYYY-MM-DD" },
    party: { type: "integer", description: "Number of guests" },
  }),
  tool("bookings", "List my reservations and their status", {}),
  tool("cancel", "Request cancellation of a reservation by reference", {
    reference: { type: "string", description: "Exact confirmed booking UUID" },
  }),
];

export function terms(q: Quote) {
  return `${q.unit} · ${q.arrival} to ${q.departure} · ${q.party} guest(s) · ${q.currency} ${(q.total / 100).toFixed(2)} total`;
}

function summary(r: Reservation, chat: string) {
  const details = terms(r);
  if (r.status === "pending_approval")
    return details + "\nAwaiting approval · /review/" + r.approval;
  if (r.status === "confirmed")
    return (
      details +
      (chat === r.chat
        ? "\nConfirmed · " + r.id
        : "\nConfirmed · open the original chat for the reference.")
    );
  if (r.status === "superseded") return details + "\nSuperseded. Request a fresh quote.";
  return details + "\n" + (r.status === "processing" ? "Processing" : "Cancelled");
}

export async function turn(ai: Ai, state: State, message: string, ctx?: Context): Promise<State> {
  const messages: Message[] = [...state.messages.slice(-20), { role: "user", content: message }];
  function reply(content: string, pending: Partial<State> = {}): State {
    return { messages: [...messages, { role: "assistant", content }], ...pending };
  }
  async function offer(stay: Stay) {
    if (!validStay(stay))
      return reply(
        "Please give valid future check-in and checkout dates and a positive guest count.",
      );
    const offers = await ctx!.provider.quotes(stay);
    if (!offers.length)
      return reply("No unit fits that stay. Try different dates or a different party size.");
    return reply(
      offers.map((q) => terms(q) + "\nReply “Book " + q.unit + "” to accept.").join("\n\n") +
        (stay.party >= 6 ? "\nGroups of six or more need approval." : ""),
      { offers },
    );
  }
  async function bookings() {
    const rows = await ctx!.provider.list();
    const latest = rows.find((r) => r.chat === ctx!.chat);
    const report = rows.map((r) => summary(r, ctx!.chat)).join("\n\n");
    if (latest?.status === "superseded") {
      const alternative = await offer(latest);
      alternative.messages.at(-1)!.content = report + "\n\n" + alternative.messages.at(-1)!.content;
      return alternative;
    }
    return reply(report || "You have no reservations.");
  }
  const command = message.toLowerCase();
  if (ctx) {
    const quote = state.offers?.find((q) => command === "book " + q.unit.toLowerCase());
    if (quote) {
      if (!validStay(quote)) return reply("Those dates have passed. Please request a new quote.");
      const row = await ctx.provider.create(quote);
      if (row.status === "processing" || row.status === "pending_approval") await ctx.start(row);
      return reply(summary(row, ctx.chat) + "\nReply “My bookings” to check status.");
    }
    if (command === "my bookings") return bookings();
    if (command === "confirm cancellation" && state.cancel) {
      const row = await ctx.provider.cancel(state.cancel);
      return reply(row ? summary(row, ctx.chat) : "Booking not found.");
    }
  }
  if (/^(book (studio|cottage|lodge)|confirm cancellation)$/i.test(message)) {
    return reply(
      "That confirmation is no longer active. Check “My bookings” or request a new quote.",
    );
  }
  // A parameterless lookup is an easy fallback for the model. Only expose it
  // when the guest is asking about an existing stay, and enforce that on dispatch.
  const lookup =
    /\b(?:my|our|existing|upcoming|current|past|previous|check|show|list|view|find|retrieve|status|reference|confirmed|approved|booked|reserved|do i have)\b/i.test(
      message,
    ) &&
    /\b(?:bookings?|reservations?|stays?|trips?|status|reference|confirmed|approved|booked|reserved)\b/i.test(
      message,
    );
  const greeting =
    /^(?:hi+|hey+|hello+|howdy|good (?:morning|afternoon|evening))(?: there| easybook)?[\s!.,?👋]*$/iu.test(
      message,
    );
  const available = greeting ? [] : tools.filter((t) => t.function.name !== "bookings" || lookup);
  const result = await ai.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
    messages: [
      {
        role: "system",
        content: `You are EasyBook, a concise accommodation assistant.
Today is ${new Date().toISOString().slice(0, 10)} UTC. Use tools for all demo property data.
Ask for missing dates and guest count before quoting. Never invent availability, policies,
prices or booking outcomes. Only exact guest commands shown with an offer can commit it.
Respond to greetings and general questions conversationally without calling tools.
Only list reservations when the guest asks about an existing stay. Never claim to book or cancel yourself.`,
      },
      ...messages,
    ],
    ...(available.length ? { tools: available } : {}),
    max_tokens: 400,
  });
  if (ctx && typeof result === "object" && "tool_calls" in result && result.tool_calls?.length) {
    const [call] = result.tool_calls;
    if (result.tool_calls.length !== 1) return reply("Please request one action at a time.");
    if (!available.some((t) => t.function.name === call.name)) {
      return reply("Hi! How can I help with your stay?");
    }
    if (call.name === "bookings") return bookings();
    let args: unknown = call.arguments ?? {};
    if (typeof args === "string") {
      try {
        args = JSON.parse(args);
      } catch {
        args = null;
      }
    }
    if (!args || typeof args !== "object")
      return reply("Please repeat the details of your request.");
    if (call.name === "quote") return offer(args as Stay);
    if (call.name === "cancel" && "reference" in args) {
      const row = (await ctx.provider.list()).find(
        (r) => r.id === args.reference && r.status === "confirmed",
      );
      if (row)
        return reply(
          terms(row) + "\n" + row.id + "\nReply “Confirm cancellation” to cancel this stay.",
          { cancel: row.id },
        );
    }
    return reply("I couldn't match that request. Try “My bookings”.");
  }
  const content =
    typeof result === "string"
      ? result.trim()
      : "response" in result
        ? result.response?.trim()
        : undefined;
  if (!content) throw Error("Empty model response");
  return reply(content);
}
