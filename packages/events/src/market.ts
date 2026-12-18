import { z } from "zod";
import { defineEvent } from "./envelope.ts";

/**
 * The wholesale price of electricity for one half-hour trading period.
 * A period is identified by `periodStart`.
 */
export const marketPriceUpdated = defineEvent(
  "market.price.updated",
  z.object({
    periodStart: z.iso.datetime(),
    /** Volume-weighted average price of trades for the period. Can be negative. */
    gbpPerMwh: z.number(),
    volumeMwh: z.number().positive(),
  }),
  { durable: true },
);

export const CARBON_RATINGS = ["very low", "low", "moderate", "high", "very high"] as const;

/**
 * How much CO2 a unit of electricity is causing, for one half-hour period.
 * The same period is reported more than once: first as a forecast, then
 * again when the measured figure arrives. The latest event for a
 * `periodStart` replaces earlier ones.
 */
export const marketCarbonUpdated = defineEvent(
  "market.carbon.updated",
  z.object({
    periodStart: z.iso.datetime(),
    forecastGramsPerKwh: z.number().nonnegative(),
    /** Null until the period has been measured. */
    actualGramsPerKwh: z.number().nonnegative().nullable(),
    rating: z.enum(CARBON_RATINGS),
  }),
  { durable: true },
);

/**
 * What a household on a half-hourly tariff pays for one half-hour, VAT
 * included. Published up to a day ahead, and final once published.
 */
export const marketHouseholdUpdated = defineEvent(
  "market.household.updated",
  z.object({
    periodStart: z.iso.datetime(),
    /** Can be negative when there is more power than demand. */
    pencePerKwh: z.number(),
  }),
  { durable: true },
);
