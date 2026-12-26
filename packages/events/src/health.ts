import { z } from "zod";
import { defineEvent } from "./envelope.ts";

/** The measures of health and the health service the site follows. All are for England. */
export const HEALTH_INDICATORS = [
  "fluAdmissions",
  "rsvAdmissions",
  "covidPositivity",
  "aeWithinFourHours",
  "aeTwelveHourWaits",
  "ambulanceCategory1",
  "ambulanceCategory2",
  "waitingList",
  "treatedWithin18Weeks",
] as const;
export type HealthIndicator = (typeof HEALTH_INDICATORS)[number];

/** How often a measure gets a new figure. */
export const HEALTH_FREQUENCIES = ["daily", "weekly", "monthly"] as const;
export type HealthFrequency = (typeof HEALTH_FREQUENCIES)[number];

/**
 * The recent history of one measure, as its publisher has it now. Past
 * figures are sent again each time because they are revised: the newest
 * account of a period replaces the one before.
 */
export const healthIndicatorUpdated = defineEvent(
  "health.indicator.updated",
  z.object({
    indicator: z.enum(HEALTH_INDICATORS),
    frequency: z.enum(HEALTH_FREQUENCIES),
    points: z
      .array(
        z.object({
          /** The day itself for a daily measure; the first day of the week or month otherwise. */
          period: z.iso.date(),
          value: z.number(),
        }),
      )
      .min(1),
  }),
  { durable: true },
);
