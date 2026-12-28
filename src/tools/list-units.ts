import { tool } from "ai";
import { z } from "zod";

export const listUnits = tool({
  description: "List all accommodation units and their guest capacities.",
  inputSchema: z.object({}),
  execute: async () => [
    { id: "studio", name: "Garden Studio", maxGuests: 2 },
    { id: "cottage", name: "Family Cottage", maxGuests: 4 },
  ],
});
