import { z } from "zod";
import { defineEvent } from "./envelope.ts";

/**
 * The measures of the public finances the site follows: what the state
 * borrows and owes, what comes in, and what goes out. All are for the UK.
 */
export const FINANCES_INDICATORS = [
  "borrowing",
  "debt",
  "debtShare",
  "receipts",
  "spending",
  "debtInterest",
  "benefits",
  "incomeTax",
  "nationalInsurance",
  "vat",
  "corporationTax",
] as const;
export type FinancesIndicator = (typeof FINANCES_INDICATORS)[number];

/**
 * The history of one measure, as the Office for National Statistics has it
 * now. Past figures are sent again each time because they are revised.
 *
 * Money that flows (everything but the two debt measures) is given as the
 * total over the twelve months ending with each period, in billions of
 * pounds: single months swing too much with the tax calendar to be read on
 * their own.
 */
export const financesIndicatorUpdated = defineEvent(
  "finances.indicator.updated",
  z.object({
    indicator: z.enum(FINANCES_INDICATORS),
    /** The day the figures were last published. Null when the publisher doesn't say. */
    releasedOn: z.iso.date().nullable(),
    /** The day the next figures are due. Null when not announced. */
    nextReleaseOn: z.iso.date().nullable(),
    points: z
      .array(
        z.object({
          /** The first day of the month. */
          period: z.iso.date(),
          value: z.number(),
        }),
      )
      .min(1),
  }),
  { durable: true },
);
