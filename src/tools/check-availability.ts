import { tool } from "ai";
import { stay } from "../booking-calendar.ts";
import type { Calendar } from "./index.ts";

export const checkAvailability = (calendar: Calendar) =>
  tool({
    description:
      "Find units that fit the guests and are free for the entire stay.",
    inputSchema: stay,
    execute: async (input) => await calendar.checkAvailability(input),
  });
