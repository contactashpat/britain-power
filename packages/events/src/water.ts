import { z } from "zod";
import { defineEvent } from "./envelope.ts";

/** Most severe first. An "alert" means be prepared; a "warning" means act; "severe" means danger to life. */
export const FLOOD_SEVERITIES = ["severe", "warning", "alert"] as const;
export type FloodSeverity = (typeof FLOOD_SEVERITIES)[number];

export const floodWarningSchema = z.object({
  id: z.string(),
  severity: z.enum(FLOOD_SEVERITIES),
  /** The stretch of river or coast it covers, in the agency's words. */
  area: z.string(),
  county: z.string().nullable(),
  riverOrSea: z.string().nullable(),
  raisedAt: z.iso.datetime().nullable(),
  /** The middle of the area, for a mark on a map. */
  position: z.object({ lon: z.number(), lat: z.number() }).nullable(),
});
export type FloodWarning = z.infer<typeof floodWarningSchema>;

/**
 * Every flood warning in force, as one list. Each event replaces the one
 * before, so a warning that has been lifted simply stops appearing.
 */
export const floodsUpdated = defineEvent(
  "water.floods.updated",
  z.object({ observedAt: z.iso.datetime(), warnings: z.array(floodWarningSchema) }),
  { durable: true },
);

/** The most stations one event may carry; a full list is sent as several events. */
export const RIVER_STATIONS_PER_EVENT = 500;

/**
 * Where rivers are measured, and the range each usually stays within.
 * This changes rarely, so it travels separately from the readings. An event
 * adds to or corrects what is known; it never removes a station.
 */
export const riverStationsUpdated = defineEvent(
  "water.stations.updated",
  z.object({
    stations: z
      .array(
        z.object({
          id: z.string(),
          name: z.string(),
          river: z.string().nullable(),
          lon: z.number(),
          lat: z.number(),
          /** Metres on the station's own scale. A level outside these is unusual for that place. */
          typicalLow: z.number(),
          typicalHigh: z.number(),
        }),
      )
      .min(1)
      .max(RIVER_STATIONS_PER_EVENT),
  }),
  { durable: true },
);

/** The newest level at each station, in metres on that station's own scale. */
export const riverLevelsUpdated = defineEvent(
  "water.levels.updated",
  z.object({
    observedAt: z.iso.datetime(),
    readings: z.array(z.object({ id: z.string(), level: z.number(), measuredAt: z.iso.datetime() })).min(1),
  }),
  { durable: true },
);

/** Rain across all gauges in one 15-minute window. */
export const rainfallUpdated = defineEvent(
  "water.rainfall.updated",
  z.object({
    measuredAt: z.iso.datetime(),
    /** Gauges that reported for this window, and how many of them caught any rain. */
    gauges: z.number().int().positive(),
    raining: z.number().int().nonnegative(),
    /** Millimetres in the window: the average over all gauges, and the wettest one. */
    meanMm: z.number().nonnegative(),
    maxMm: z.number().nonnegative(),
  }),
  { durable: true },
);
