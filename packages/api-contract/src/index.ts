import { CARBON_RATINGS, fuelSchema } from "@britain-power/events";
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
      /** Totals across all undersea links, each zero or more. */
      importMw: z.number(),
      exportMw: z.number(),
    }),
  ),
});
export type GenerationHistory = z.infer<typeof generationHistorySchema>;

export const HISTORY_MAX_HOURS = 168;

/** Either part is null until its first reading has been recorded. */
export const latestMarketSchema = z.object({
  price: z
    .object({
      periodStart: z.iso.datetime(),
      /** Wholesale price for the half-hour. Can be negative. */
      gbpPerMwh: z.number(),
    })
    .nullable(),
  carbon: z
    .object({
      periodStart: z.iso.datetime(),
      gramsPerKwh: z.number(),
      /** True while the figure is still a forecast, not yet measured. */
      isForecast: z.boolean(),
      rating: z.enum(CARBON_RATINGS),
    })
    .nullable(),
});
export type LatestMarket = z.infer<typeof latestMarketSchema>;

export const marketHistorySchema = z.object({
  hours: z.number(),
  /** Half-hourly, oldest first. */
  prices: z.array(z.object({ periodStart: z.iso.datetime(), gbpPerMwh: z.number() })),
  carbon: z.array(z.object({ periodStart: z.iso.datetime(), gramsPerKwh: z.number() })),
});
export type MarketHistory = z.infer<typeof marketHistorySchema>;

export const SERVICE_STATES = ["up", "degraded", "down", "unknown"] as const;

export const statusSchema = z.object({
  services: z.array(
    z.object({
      name: z.string(),
      /** unknown: not heard from yet, but the API has only just started listening. */
      state: z.enum(SERVICE_STATES),
      lastSeen: z.iso.datetime().nullable(),
      problems: z.array(z.string()),
    }),
  ),
});
export type Status = z.infer<typeof statusSchema>;
