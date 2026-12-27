import type { Debug } from "./debug.ts";
import { stayError, validStay, type Provider, type Quote, type Reservation, type Stay } from "./provider.ts";

export type Message = { role: "user" | "assistant"; content: string };
export type State = { messages: Message[]; offers?: Quote[]; confirmed?: Reservation[] };
type Context = { debug?: Debug; provider: Provider; start: (row: Reservation) => Promise<void>; chat: string };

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
  tool("quote", "List available units and stay totals for the requested dates and guest count", {
    arrival: { type: "string", description: "Check-in YYYY-MM-DD" },
    departure: { type: "string", description: "Checkout YYYY-MM-DD" },
    party: { type: "integer", description: "Number of guests" },
  }),
  tool("bookings", "List my reservations and their status", {}),
  tool("book", "Submit a previously offered quote after guest acceptance", {
    offer: { type: "integer", description: "Offer number from the previous conversation" },
  }),
  tool("cancel", "Cancel a previously reviewed stay after explicit guest confirmation", {
    booking: { type: "integer", description: "Booking number from the previous conversation" },
  }),
];

export function terms(q: Quote) {
  return `${q.unit} · ${q.arrival} to ${q.departure} · ${q.party} guest(s) · ${q.currency} ${(q.total / 100).toFixed(2)} total`;
}

function details(q: Quote) {
  const { unit, arrival, departure, party, currency, total } = q;
  return { unit, arrival, departure, party, currency, total: total / 100 };
}

function reservation(r: Reservation, chat: string) {
  return {
    ...details(r),
    status: r.status,
    reference: r.status === "confirmed" && r.chat === chat ? r.id : undefined,
    review: r.status === "pending_approval" ? "/review/" + r.approval : undefined,
  };
}

export async function turn(ai: Ai, state: State, message: string, ctx?: Context): Promise<State> {
  const debug = ctx?.debug;
  debug?.("turn.start", { message, history: state.messages.length });
  const messages: Message[] = [...state.messages.slice(-20), { role: "user", content: message }];
  const offers: Quote[] = [];
  const confirmed = [...(state.confirmed ?? [])];
  const previous = {
    offers: state.offers?.map((q, i) => ({ offer: i + 1, ...details(q) })),
    bookings: state.confirmed?.map((r, i) => ({ booking: i + 1, ...details(r) })),
  };
  const prompt = [
    {
      role: "system",
      content: `You are EasyBook, a concise accommodation assistant. Today is ${new Date().toISOString().slice(0, 10)} UTC.
Respond naturally to greetings and questions. Use tools for property data and existing stays.
Ask for missing dates and guest count before quoting. Always call quote before claiming availability.
The chat displays each returned unit, dates, guest count and stay total below your reply.
Refer to options by their exact unit names and ask which the guest prefers. Use only the
provider currency (ZAR, South African rand), never dollars. Groups of six or more require manager approval.
Only book after the guest explicitly accepts a specific offer. Before cancellation, look up
the stay, summarize it and ask for confirmation. Only cancel after a clear affirmative reply.
Clarify ambiguous choices. Never require special wording or expose internal tool numbers.
Use the previous conversation's numbers for book and cancel. You may call multiple tools.
Report only actual tool outcomes. Processing is not confirmed. For pending approval say
Awaiting approval and include the exact review path. Suggest checking status via My bookings.
Only share a supplied confirmed reference. Otherwise direct guests to the original chat for it.
For superseded stays, quote alternatives and ask for fresh acceptance.
Previous conversation data (may be stale, use bookings for current status): ${JSON.stringify(previous)}`,
    },
    ...messages,
  ];

  async function execute(name: string, input: unknown, context: Context) {
    const { provider, chat } = context;
    if (name === "bookings") {
      const rows = await provider.list();
      confirmed.length = 0;
      return rows.map((r) => ({
        ...reservation(r, chat),
        booking: r.status === "confirmed" ? confirmed.push(r) : undefined,
      }));
    }
    let args = input;
    if (typeof args === "string") {
      try {
        args = JSON.parse(args);
      } catch {
        return { error: "Invalid JSON arguments" };
      }
    }
    if (!args || typeof args !== "object") return { error: "Missing arguments" };
    if (name === "quote") {
      const stay = args as Stay;
      const error = stayError(stay);
      if (error) return { error };
      return (await provider.quotes(stay)).map((q) => ({ offer: offers.push(q), ...details(q) }));
    }
    if (name === "book" && "offer" in args && typeof args.offer === "number") {
      const quote = state.offers?.[args.offer - 1];
      if (offers.length || !quote || !validStay(quote)) return { error: "Request a fresh quote and acceptance" };
      const row = await provider.create(quote);
      if (row.status === "processing" || row.status === "pending_approval") await context.start(row);
      return reservation(row, chat);
    }
    if (name === "cancel" && "booking" in args && typeof args.booking === "number") {
      const target = state.confirmed?.[args.booking - 1];
      if (!target || confirmed[args.booking - 1]?.id !== target.id)
        return { error: "Look up the stay and ask for confirmation first" };
      const row = await provider.cancel(target.id);
      if (!row) return { error: "Booking not found" };
      const index = confirmed.findIndex((r) => r.id === row.id);
      if (index >= 0) confirmed.splice(index, 1);
      return reservation(row, chat);
    }
    return { error: "Unknown tool or invalid arguments" };
  }

  for (let round = 0; round <= 5; round++) {
    const model = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
    const started = Date.now();
    debug?.("model.start", { model, round, toolsEnabled: round < 5 });
    const result = await ai.run(model, {
      messages: [...prompt],
      ...(round < 5 ? { tools } : {}),
      max_tokens: 600,
    });
    debug?.("model.result", {
      round, durationMs: Date.now() - started,
      response: typeof result === "string" ? result : "response" in result ? result.response : undefined,
      calls: typeof result === "object" && "tool_calls" in result ? result.tool_calls?.length ?? 0 : 0,
    });
    if (ctx && typeof result === "object" && "tool_calls" in result && result.tool_calls?.length) {
      if (round === 5) break;
      for (const call of result.tool_calls) {
        const start = Date.now();
        debug?.("tool.call", { round, name: call.name, arguments: call.arguments });
        const output = await execute(call.name ?? "", call.arguments, ctx);
        debug?.("tool.result", { round, name: call.name, durationMs: Date.now() - start, output });
        prompt.push({ role: "tool", content: JSON.stringify({ ...call, output }) });
      }
      continue;
    }
    const content = typeof result === "string" ? result.trim()
      : "response" in result ? result.response?.trim() : undefined;
    if (!content) throw Error("Empty model response");
    const reply = offers.length ? [content, offers.map(terms).join("\n")].join("\n\n") : content;
    return {
      messages: [...messages, { role: "assistant", content: reply }],
      offers: offers.length ? offers : state.offers,
      confirmed,
    };
  }
  throw Error("Tool round limit reached");
}
