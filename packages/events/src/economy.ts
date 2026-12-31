import { z } from "zod";
import { defineEvent } from "./envelope.ts";

/** The measures of the economy the site follows. */
export const ECONOMY_INDICATORS = [
  "bankRate",
  "inflation",
  "unemployment",
  "employment",
  "wageGrowth",
  "gdpGrowth",
  "usdPerGbp",
  "eurPerGbp",
  "giltYield10y",
] as const;
export type EconomyIndicator = (typeof ECONOMY_INDICATORS)[number];

/**
 * The countries whose economies the site follows, by their two-letter ISO
 * codes. The measures keep the names Britain gives them: "bankRate" is a
 * country's central bank rate, and "giltYield10y" is what its government
 * pays to borrow for ten years.
 */
export const COUNTRIES = ["GB", "US", "DE", "FR", "IT", "ES", "NL", "SE", "DK", "NO"] as const;
export type Country = (typeof COUNTRIES)[number];

/** How often a measure gets a new figure. */
export const ECONOMY_FREQUENCIES = ["daily", "monthly", "quarterly"] as const;
export type EconomyFrequency = (typeof ECONOMY_FREQUENCIES)[number];

/**
 * The recent history of one measure, as its publisher has it now. Past
 * figures are sent again each time because statisticians revise them: the
 * newest account of a period replaces the one before.
 */
export const economyIndicatorUpdated = defineEvent(
  "economy.indicator.updated",
  z.object({
    /** Whose economy. Events from before the site followed a second country carry none, and are Britain's. */
    country: z.enum(COUNTRIES).default("GB"),
    indicator: z.enum(ECONOMY_INDICATORS),
    frequency: z.enum(ECONOMY_FREQUENCIES),
    /** The day the publisher last put out figures for this measure. Null when it doesn't say. */
    releasedOn: z.iso.date().nullable(),
    /** The day the next figures are due. Null when not announced. */
    nextReleaseOn: z.iso.date().nullable(),
    points: z
      .array(
        z.object({
          /** The day itself for a daily measure; the first day of the month or quarter otherwise. */
          period: z.iso.date(),
          value: z.number(),
        }),
      )
      .min(1),
  }),
  { durable: true },
);

type EconomyUpdate = z.infer<typeof economyIndicatorUpdated.schema>["data"];

/**
 * A long series as several updates of at most `size` figures, oldest first.
 * Fifty years of daily figures is 13,000 points: too much for one event.
 */
export function inChunks(update: EconomyUpdate, size: number): EconomyUpdate[] {
  const chunks: EconomyUpdate[] = [];
  for (let start = 0; start < update.points.length; start += size) {
    chunks.push({ ...update, points: update.points.slice(start, start + size) });
  }
  return chunks;
}
