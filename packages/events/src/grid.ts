import { z } from "zod";
import { defineEvent } from "./envelope.ts";

/**
 * The frequency of the grid, sampled every few seconds. It sits at 50 Hz
 * when supply and demand match, falls when demand is ahead and rises when
 * supply is. One event carries the samples from one poll, oldest first.
 */
export const frequencyUpdated = defineEvent(
  "grid.frequency.updated",
  z.object({
    samples: z.array(z.object({ measuredAt: z.iso.datetime(), hz: z.number().positive() })).min(1),
  }),
  { durable: true },
);
