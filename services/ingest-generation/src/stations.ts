import type { DataOf, stationsUpdated } from "@britain-power/events";
import { STATIONS, type Station } from "@britain-power/stations";
import { z } from "zod";

/**
 * Elexon's Physical Notifications: the output each generating unit has told
 * the grid it plans to deliver, as straight-line segments between two times.
 * This file is the only place that knows about units; the rest of the
 * system deals in stations.
 */
const PN_URL = process.env.ELEXON_PN_URL ?? "https://data.elexon.co.uk/bmrs/api/v1/datasets/PN/stream";
const REQUEST_TIMEOUT_MS = 30_000;
const MINUTE_MS = 60_000;

const responseSchema = z.array(
  z.object({
    nationalGridBmUnit: z.string(),
    timeFrom: z.iso.datetime(),
    timeTo: z.iso.datetime(),
    levelFrom: z.number(),
    levelTo: z.number(),
  }),
);
export type PlanSegment = z.infer<typeof responseSchema>[number];
export type StationOutput = DataOf<typeof stationsUpdated>;

/** Every unit's plan segments that overlap the minute around `at`. */
export async function fetchPlans(at: Date, signal?: AbortSignal): Promise<PlanSegment[]> {
  const url = new URL(PN_URL);
  url.searchParams.set("from", new Date(at.getTime() - MINUTE_MS).toISOString());
  url.searchParams.set("to", new Date(at.getTime() + MINUTE_MS).toISOString());

  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.ok) throw new Error(`Elexon responded ${response.status}`);
  return responseSchema.parse(await response.json());
}

/** A unit's planned level at one moment, on the straight line its segment describes. */
function levelAt(segment: PlanSegment, time: number): number | null {
  const from = Date.parse(segment.timeFrom);
  const to = Date.parse(segment.timeTo);
  if (time < from || time > to) return null;
  if (to === from) return segment.levelTo;
  return segment.levelFrom + ((segment.levelTo - segment.levelFrom) * (time - from)) / (to - from);
}

/**
 * Add up each station's units at `at`. A unit with no plan for that moment
 * counts as zero; a station none of whose units has one is left out, so
 * "no reading" is never mistaken for "switched off".
 */
export function toStationOutput(
  segments: PlanSegment[],
  at: Date,
  stations: Station[] = STATIONS,
): StationOutput | null {
  const time = at.getTime();
  const byUnit = new Map<string, number>();
  for (const segment of segments) {
    const level = levelAt(segment, time);
    if (level !== null) byUnit.set(segment.nationalGridBmUnit, level);
  }

  const output: StationOutput["stations"] = [];
  for (const station of stations) {
    const levels = station.units.map((unit) => byUnit.get(unit)).filter((level) => level !== undefined);
    if (levels.length === 0) continue;
    output.push({ id: station.id, mw: Math.round(levels.reduce((sum, level) => sum + level, 0)) });
  }
  return output.length > 0 ? { measuredAt: at.toISOString(), stations: output } : null;
}
