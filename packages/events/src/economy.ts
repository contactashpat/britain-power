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
