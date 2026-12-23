import { z } from "zod";
import { defineEvent } from "./envelope.ts";

/** How electricity is made, in the handful of kinds that mean the same in every country. */
export const EUROPE_SOURCES = ["nuclear", "wind", "solar", "hydro", "biomass", "gas", "coal", "oil", "other"] as const;
export type EuropeSource = (typeof EUROPE_SOURCES)[number];
/** The kinds that put little or no carbon dioxide into the air as they run. */
export const LOW_CARBON_SOURCES: readonly EuropeSource[] = ["nuclear", "wind", "solar", "hydro", "biomass"];

const megawatts = z.number().nonnegative();
const country = z.string().regex(/^[A-Z]{2}$/);

/** One country's electricity generation at one moment, by kind of source. */
export const europeGenerationUpdated = defineEvent(
  "europe.generation.updated",
  z.object({
    country,
    measuredAt: z.iso.datetime(),
    sources: z.object(Object.fromEntries(EUROPE_SOURCES.map((source) => [source, megawatts])) as Record<EuropeSource, typeof megawatts>),
    /** Trade with neighbours: positive is buying in, negative selling out. Null when not published. */
    netImportMw: z.number().nullable(),
  }),
  { durable: true },
);

/** The day-ahead wholesale price in one country's market zone, for the quarter-hour or hour starting at `periodStart`. */
export const europePriceUpdated = defineEvent(
  "europe.price.updated",
  z.object({ country, zone: z.string(), periodStart: z.iso.datetime(), eurPerMwh: z.number() }),
  { durable: true },
);

/**
 * Electricity crossing one country's borders, as that country's grid
 * operators measured it. Each border is reported from both sides, by the two
 * countries separately, and the two may be from different moments.
 */
export const europeFlowsUpdated = defineEvent(
  "europe.flows.updated",
  z.object({
    country,
    flows: z.array(
      z.object({
        neighbour: country,
        measuredAt: z.iso.datetime(),
        /** Positive is coming in from the neighbour, negative going out to it. */
        importMw: z.number(),
      }),
    ),
  }),
  { durable: true },
);
