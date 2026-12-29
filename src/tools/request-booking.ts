import { tool } from "ai";
import { booking } from "../booking-calendar.ts";
import { requestBooking } from "../booking-workflow.ts";

export const bookingRequest = (
  ctx: Pick<ExecutionContext, "exports">,
  guestId: string,
  chat: string,
) =>
  tool({
    description:
      "Request a five-minute hold for host review. Choosing an offered unit is sufficient consent. Ask for any missing stay details, including guest count. A hold is not a confirmed booking.",
    inputSchema: booking,
    execute: (input, { toolCallId }) =>
      requestBooking(ctx, { guestId, chat }, input, chat + ":" + toolCallId),
  });
