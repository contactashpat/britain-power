import { z } from "zod";
import { defineEvent } from "./envelope.ts";

/**
 * The companies that run the local networks delivering power to homes, each
 * in its own part of Britain. A power cut is their business, not the
 * national grid's.
 */
export const NETWORK_OPERATORS = {
  ukpn: { name: "UK Power Networks", area: "London, the South East and the East of England" },
} as const;
export type NetworkOperator = keyof typeof NETWORK_OPERATORS;
const operatorSchema = z.enum(Object.keys(NETWORK_OPERATORS) as [NetworkOperator, ...NetworkOperator[]]);

export const OUTAGE_KINDS = ["unplanned", "planned"] as const;

export const outageSchema = z.object({
  /** The operator's own reference, unique within that operator. */
  id: z.string().min(1),
  /** Planned work is announced to households in advance; an unplanned cut is a fault. */
  kind: z.enum(OUTAGE_KINDS),
  startedAt: z.iso.datetime().nullable(),
  estimatedRestoreAt: z.iso.datetime().nullable(),
  /** Homes and businesses without power. */
  customers: z.number().int().nonnegative(),
  /** The postcode district, such as "N15 4". Never a full postcode. */
  area: z.string().nullable(),
  /** Roughly where, or null when the operator gives no position. */
  position: z.object({ lon: z.number(), lat: z.number() }).nullable(),
});
export type Outage = z.infer<typeof outageSchema>;

/**
 * Every power cut one operator has open at one moment. It is the whole list,
 * not a change to it: a cut missing from a later event has been restored. A
 * later event for the same operator replaces an earlier one.
 */
export const outagesUpdated = defineEvent(
  "outages.updated",
  z.object({
    operator: operatorSchema,
    observedAt: z.iso.datetime(),
    outages: z.array(outageSchema),
  }),
  { durable: true },
);
