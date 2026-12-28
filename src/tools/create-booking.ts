import { tool } from "ai";
import { booking } from "../booking-calendar.ts";
import type { Calendar } from "./index.ts";

export const createBooking = (calendar: Calendar, guestId: string) =>
  tool({
    description:
      "Reserve one unit only after the guest explicitly confirms the exact stay.",
    inputSchema: booking,
    execute: async (input) => await calendar.createBooking(guestId, input),
  });
