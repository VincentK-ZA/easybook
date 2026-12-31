import type { Booking } from "./booking.ts";
import { bookingUpdate } from "./telegram.ts";
import type { Env } from "./booking-agent.ts";
import {
  WorkflowEntrypoint,
  type WorkflowEvent,
  type WorkflowStep,
} from "cloudflare:workers";
import type { z } from "zod";
import { type booking, validate } from "./booking-calendar.ts";

type Params = { guestId: string; chat?: string };

export async function requestBooking(
  ctx: Pick<ExecutionContext, "exports">,
  params: Params,
  input: z.infer<typeof booking>,
  key: string,
) {
  const error = validate(input);
  if (error) return { error };
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify([params.guestId, key])),
  );
  const id = Array.from(new Uint8Array(bytes).slice(0, 16), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
  const row = await ctx.exports.BookingCalendar.getByName("easybook").request(
    params.guestId,
    id,
    input,
  );
  if (!row) return { error: "Idempotency key already used for another stay." };
  if (row.status === "requested") {
    try {
      await ctx.exports.BookingWorkflow.create({ id, params });
    } catch (error) {
      // A concurrent retry may have already started this instance.
      await ctx.exports.BookingWorkflow.get(id).catch(() => {
        throw error;
      });
    }
  }
  console.log({ bookingId: id, status: row.status });
  return { booking: row };
}

export class BookingWorkflow extends WorkflowEntrypoint<Env, Params> {
  async run(event: WorkflowEvent<Params>, step: WorkflowStep) {
    const { guestId, chat } = event.payload;
    const id = event.instanceId;
    const calendar = this.ctx.exports.BookingCalendar.getByName("easybook");
    let row = await step.do<Booking>("Hold unit", () =>
      calendar.hold(guestId, id),
    );
    const telegramId = /^telegram-(\d+)$/.exec(chat ?? "")?.[1];
    if (row.status === "pending") {
      if (telegramId) {
        await step
          .do(
            "Telegram host review",
            { retries: { limit: 2, delay: "2 seconds" } },
            () => bookingUpdate(this.env, telegramId, row),
          )
          .catch(() => console.warn("Telegram host review unavailable"));
      }
      const remaining = row.expiresAt! * 1000 - Date.now();
      if (remaining > 0) {
        try {
          await step.waitForEvent("Await host decision", {
            type: "host-decision",
            timeout: remaining,
          });
        } catch (error) {
          if (Date.now() < row.expiresAt! * 1000) throw error;
        }
      }
      row = await step.do<Booking>("Resolve booking", () =>
        calendar.resolve(guestId, id),
      );
    }
    if (telegramId)
      await step.do("Telegram booking result", () =>
        bookingUpdate(this.env, telegramId, row),
      );
    else if (chat)
      await step.do("Notify guest", async () => {
        await this.ctx.exports.BookingAgent.getByName(chat).notifyBooking(id);
      });
    console.log({ bookingId: id, status: row.status });
    return row;
  }
}
