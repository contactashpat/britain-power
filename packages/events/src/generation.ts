import { z } from "zod";
import { defineEvent } from "./envelope.ts";

/**
 * Our own fuel categories. Source-specific codes (Elexon's CCGT, NPSHYD, ...)
 * are translated at the edge and never appear on the bus.
 */
export const FUELS = [
  "wind",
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
