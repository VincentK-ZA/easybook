import { tool } from "ai";
import { z } from "zod";
import type { Calendar } from "./index.ts";

export const listBookings = (calendar: Calendar, guestId: string) =>
  tool({
    description:
      "List this guest's bookings with current status across all chats, newest first. Only confirmed status means a reservation is secured. Include its booking ID.",
    inputSchema: z.object({}),
    execute: () => calendar.listBookings(guestId),
  });
