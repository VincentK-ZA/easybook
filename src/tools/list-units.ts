import { tool } from "ai";
import { z } from "zod";
import type { Calendar } from "./index.ts";

export const listUnits = (calendar: Calendar) =>
  tool({
    description: "List accommodation units and guest capacities.",
    inputSchema: z.object({}),
    execute: () => calendar.listUnits(),
  });
