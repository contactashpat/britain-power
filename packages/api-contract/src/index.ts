import { fuelSchema } from "@britain-power/events";
import { z } from "zod";

/** What the API promises the page. Both sides import these schemas. */

export const latestGenerationSchema = z.object({
  measuredAt: z.iso.datetime(),
  fuels: z.array(z.object({ fuel: fuelSchema, mw: z.number() })),
  /** Positive mw is importing into Britain. */
  interconnectors: z.array(
    z.object({ id: z.string(), name: z.string(), country: z.string(), mw: z.number() }),
  ),
  totals: z.object({
    /** Output of large power stations in Britain. */
    generationMw: z.number(),
    importMw: z.number(),
    exportMw: z.number(),
    /** Generation plus imports minus exports: what the grid is supplying. */
    supplyMw: z.number(),
  }),
});
export type LatestGeneration = z.infer<typeof latestGenerationSchema>;

export const generationHistorySchema = z.object({
  hours: z.number(),
  points: z.array(
    z.object({
      measuredAt: z.iso.datetime(),
      /** Megawatts by fuel. A fuel missing from a reading is absent, not zero. */
      fuels: z.partialRecord(fuelSchema, z.number()),
      netImportMw: z.number(),
    }),
  ),
});
export type GenerationHistory = z.infer<typeof generationHistorySchema>;

export const HISTORY_MAX_HOURS = 168;
