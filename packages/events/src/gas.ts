import { z } from "zod";
import { defineEvent } from "./envelope.ts";

/**
 * Gas moves through the national pipe network measured as a rate: millions
 * of cubic metres a day ("mcm a day"), even when the reading is for one
 * moment. The gas in the pipes themselves, the linepack, is a volume in mcm.
 */
const rate = z.number().nonnegative();

/**
 * One reading of the national gas network: what each entry point is putting
 * in, what each kind of user is taking out, and how much is in the pipes.
 * Entry point ids are the ones listed in the gas-network package.
 */
export const gasFlowsUpdated = defineEvent(
  "gas.flows.updated",
  z.object({
    measuredAt: z.iso.datetime(),
    entries: z.array(z.object({ id: z.string(), mcmPerDay: rate })).min(1),
    demand: z.object({
      /** Local gas networks: homes, shops, offices and smaller industry. */
      local: rate,
      powerStations: rate,
      /** Large industry connected straight to the national network. */
      industry: rate,
      /** Being put into storage. */
      storage: rate,
      /** Leaving by pipeline for Ireland and the continent. */
      exports: rate,
    }),
    /**
     * The exports again, split by the pipeline they leave through. Readings
     * published before this was added don't have it.
     */
    exportRoutes: z.object({ ireland: rate, belgium: rate, netherlands: rate }).optional(),
    supplyMcmPerDay: rate,
    demandMcmPerDay: rate,
    linepackMcm: z.number().positive(),
  }),
  { durable: true },
);

const gasDay = z.iso.date();

/**
 * The slower figures, each published once a gas day (which runs 5am to 5am)
 * and each for whichever day it was last published for. A part is null when
 * the source had nothing for it.
 */
export const gasDailyUpdated = defineEvent(
  "gas.daily.updated",
  z.object({
    observedAt: z.iso.datetime(),
    /** The average price gas changed hands at on the day. */
    price: z.object({ gasDay, pencePerKwh: z.number() }).nullable(),
    /** Gas in the storage sites, and the room left in them, as energy. */
    storage: z.object({ gasDay, stockKwh: z.number().nonnegative(), spaceKwh: z.number().nonnegative() }).nullable(),
    linepack: z.object({ gasDay, openingMcm: z.number().positive(), predictedClosingMcm: z.number().positive().nullable() }).nullable(),
    /** True when the network operator has asked for more gas today because supply is tight. */
    balancingNotice: z.boolean().nullable(),
  }),
  { durable: true },
);
