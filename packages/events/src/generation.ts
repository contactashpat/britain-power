import { z } from "zod";
import { defineEvent } from "./envelope.ts";

/**
 * Our own fuel categories. Source-specific codes (Elexon's CCGT, NPSHYD, ...)
 * are translated at the edge and never appear on the bus.
 */
export const FUELS = [
  "wind",
  "solar",
  "gas",
  "nuclear",
  "biomass",
  "hydro",
  "pumpedStorage",
  "coal",
  "oil",
  "other",
] as const;
export const fuelSchema = z.enum(FUELS);
export type Fuel = z.infer<typeof fuelSchema>;

/** The undersea links we know about. An unknown id on the bus is still valid. */
export const INTERCONNECTORS: Record<string, { name: string; country: string }> = {
  INTFR: { name: "IFA", country: "France" },
  INTIFA2: { name: "IFA2", country: "France" },
  INTELEC: { name: "ElecLink", country: "France" },
  INTNED: { name: "BritNed", country: "Netherlands" },
  INTNEM: { name: "Nemo Link", country: "Belgium" },
  INTNSL: { name: "North Sea Link", country: "Norway" },
  INTVKL: { name: "Viking Link", country: "Denmark" },
  INTIRL: { name: "Moyle", country: "Northern Ireland" },
  INTEW: { name: "East-West", country: "Ireland" },
  INTGRNL: { name: "Greenlink", country: "Ireland" },
};

/**
 * One reading of what is feeding the transmission grid. A reading is
 * identified by `measuredAt`: two events with the same value are the same fact.
 */
export const generationUpdated = defineEvent(
  "generation.updated",
  z.object({
    measuredAt: z.iso.datetime(),
    /** Output of large power stations, in megawatts, one entry per fuel. */
    fuels: z.array(z.object({ fuel: fuelSchema, mw: z.number() })).min(1),
    /** Flow on each undersea link in megawatts. Positive is importing into Britain. */
    interconnectors: z.array(z.object({ id: z.string().min(1), mw: z.number() })),
  }),
  { durable: true },
);

/**
 * An estimate of what solar panels across Britain produced over one
 * half-hour. Most solar sits on rooftops and local networks, where the
 * transmission grid cannot meter it, so it never appears in
 * `generation.updated`. Recent periods are revised as the estimate improves:
 * the latest event for a `periodStart` replaces earlier ones.
 */
export const solarUpdated = defineEvent(
  "generation.solar.updated",
  z.object({
    periodStart: z.iso.datetime(),
    /** Average output across the half-hour, in megawatts. */
    mw: z.number().nonnegative(),
  }),
  { durable: true },
);

/**
 * What each large power station should be producing at one moment: the plan
 * its operator declared to the grid ahead of time, changed by any instruction
 * the control room has given since. Not a meter reading: for wind farms the
 * plan is a forecast. A later event replaces an earlier one.
 */
export const stationsUpdated = defineEvent(
  "generation.stations.updated",
  z.object({
    measuredAt: z.iso.datetime(),
    /** Negative while a pumped-storage station is pumping. */
    stations: z
      .array(
        z.object({
          id: z.string(),
          mw: z.number(),
          /**
           * How far below its plan the control room has told the station to
           * run, usually because the wires cannot carry its power away.
           * Events from before this was read do not have it.
           */
          turnedDownMw: z.number().nonnegative().default(0),
        }),
      )
      .min(1),
  }),
  { durable: true },
);
