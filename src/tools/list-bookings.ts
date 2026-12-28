import { tool } from "ai";
import { z } from "zod";
import type { Calendar } from "./index.ts";

export const listBookings = (calendar: Calendar, guestId: string) =>
  tool({
    description:
      "List this guest's reservations across all chats, newest first.",
    inputSchema: z.object({}),
    execute: () => calendar.listBookings(guestId),
  });
