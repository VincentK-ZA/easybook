import { tool } from "ai";
import { availability } from "../booking-calendar.ts";
import type { Calendar } from "./index.ts";

export const checkAvailability = (calendar: Calendar) =>
  tool({
    description:
      "Find units free for the entire date range. Omit guests if unknown to show all available units and capacities. Include guests when known to filter by capacity.",
    inputSchema: availability,
    execute: async (input) => await calendar.checkAvailability(input),
  });
