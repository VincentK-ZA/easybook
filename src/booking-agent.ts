import { tool, type UIMessage } from "ai";
import { z } from "zod";
import { stayError, validStay, type Owner, type Provider, type Quote, type Reservation } from "./provider.ts";

export type Message = { role: "user" | "assistant"; content: string };
export type State = {
  owner?: Owner;
  messages?: Message[]; // Chat history from before Think was installed.
  offers?: Quote[];
  confirmed?: Reservation[];
  newOffers?: Quote[];
  reviewed?: Reservation[];
};

type Context = {
  provider: Provider;
  read: () => State;
  save: (state: State) => void;
  start: (row: Reservation) => Promise<void>;
};

const positive = z.number().int().positive();
const positiveInteger = z.union([positive, z.string().regex(/^\d+$/).transform(Number).pipe(positive)]);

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

export function begin(state: State, owner: Owner): State {
  return {
    owner, messages: state.messages ?? [],
    offers: state.newOffers ?? state.offers ?? [],
    confirmed: state.reviewed ?? state.confirmed ?? [],
  };
}

export function instructions(state: State) {
  const previous = {
    offers: state.offers?.map((q, i) => ({ offer: i + 1, ...details(q) })),
    bookings: state.confirmed?.map((r, i) => ({ booking: i + 1, ...details(r) })),
  };
  return `You are EasyBook, a concise accommodation assistant. Today is ${new Date().toISOString().slice(0, 10)} UTC.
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
Previous conversation data (may be stale, use bookings for current status): ${JSON.stringify(previous)}`;
}

export function bookingTools({ provider, read, save, start }: Context) {
  return {
    quote: tool({
      description: "List available units and stay totals. Ask for dates and guest count first.",
      inputSchema: z.object({
        arrival: z.string().describe("Check-in YYYY-MM-DD"),
        departure: z.string().describe("Checkout YYYY-MM-DD"),
        party: positiveInteger.describe("Guest count"),
      }),
      execute: async (stay) => {
        const error = stayError(stay);
        const state = read();
        const offers = [...(state.newOffers ?? [])];
        const matches = (q: Quote) => q.arrival === stay.arrival &&
          q.departure === stay.departure && q.party === stay.party;
        if (!error && !offers.some(matches)) offers.push(...await provider.quotes(stay));
        const options = offers.flatMap((q, i) => matches(q) ? [{ offer: i + 1, terms: terms(q) }] : []);
        save({ ...state, newOffers: offers });
        return error ? { error } : { options };
      },
    }),
    bookings: tool({
      description: "List the guest's current reservations and statuses",
      inputSchema: z.object({}),
      execute: async () => {
        const rows = await provider.list();
        const state = read();
        const reviewed: Reservation[] = [];
        const result = rows.map((r) => ({
          ...reservation(r, state.owner!.chat),
          booking: r.status === "confirmed" ? reviewed.push(r) : undefined,
        }));
        save({ ...state, reviewed });
        return result;
      },
    }),
    book: tool({
      description: "Submit a previously offered quote after explicit guest acceptance",
      inputSchema: z.object({ offer: positiveInteger }),
      execute: async ({ offer }) => {
        const state = read();
        const quote = state.offers?.[offer - 1];
        if (state.newOffers || !quote || !validStay(quote))
          return { error: "Request a fresh quote and acceptance" };
        const row = await provider.create(quote);
        if (row.status === "processing" || row.status === "pending_approval") await start(row);
        return reservation(row, state.owner!.chat);
      },
    }),
    cancel: tool({
      description: "Cancel a previously reviewed stay after explicit guest confirmation",
      inputSchema: z.object({ booking: positiveInteger }),
      execute: async ({ booking }) => {
        const state = read();
        const target = state.confirmed?.[booking - 1];
        if (!target || (state.reviewed && state.reviewed[booking - 1]?.id !== target.id))
          return { error: "Look up the stay and ask for confirmation first" };
        const row = await provider.cancel(target.id);
        if (!row) return { error: "Booking not found" };
        save({ ...state, reviewed: (state.reviewed ?? state.confirmed ?? []).filter((r) => r.id !== row.id) });
        return reservation(row, state.owner!.chat);
      },
    }),
  };
}

// Project Think's transcript onto the browser's text-only chat protocol.
export function history(messages: readonly UIMessage[]): Message[] {
  const chat: Message[] = [];
  let options = new Set<string>();
  let failure = "";
  let text = "";
  function flush() {
    const content = options.size ? [text, ...options].filter(Boolean).join("\n") : failure || text;
    if (content) chat.push({ role: "assistant", content });
    options = new Set();
    failure = text = "";
  }
  for (const message of messages) {
    const content = message.parts.map((p) => p.type === "text" ? p.text : "").join("").trim();
    if (message.role === "user") {
      flush();
      chat.push({ role: "user", content });
    } else if (message.role === "assistant") {
      if (content) text = content;
      for (const part of message.parts) {
        if (part.type !== "tool-quote" && !(part.type === "dynamic-tool" && part.toolName === "quote")) continue;
        failure = "I couldn't check availability. Please check the dates and guest count.";
        if (part.state !== "output-available") continue;
        const result = part.output as { options?: { terms: string }[] };
        if (result.options) {
          failure = "No units are available for that stay.";
          for (const option of result.options) options.add(option.terms);
        }
      }
    }
  }
  flush();
  return chat;
}
