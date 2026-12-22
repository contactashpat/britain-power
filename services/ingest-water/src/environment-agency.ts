import type { DataOf, FloodWarning, rainfallUpdated, riverLevelsUpdated, riverStationsUpdated } from "@britain-power/events";
import { z } from "zod";

/**
 * The Environment Agency's flood-monitoring API (Open Government Licence
 * v3.0). It covers England only. This file is the only place that knows the
 * API's addresses and field names.
 */
const API = process.env.FLOOD_MONITORING_URL ?? "https://environment.data.gov.uk/flood-monitoring";
/** The station list is several megabytes. */
const REQUEST_TIMEOUT_MS = 120_000;

type Station = DataOf<typeof riverStationsUpdated>["stations"][number];
type Reading = DataOf<typeof riverLevelsUpdated>["readings"][number];
type Rainfall = DataOf<typeof rainfallUpdated>;

async function fetchItems<S extends z.ZodType>(path: string, schema: S, signal?: AbortSignal): Promise<z.infer<S>> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetch(`${API}${path}`, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.ok) throw new Error(`The Environment Agency responded ${response.status} for ${path}`);
  const body = (await response.json()) as { items?: unknown };
  return schema.parse(body.items);
}

/** The API gives some fields as a list when a station has been recorded twice; the first will do. */
const oneOf = <S extends z.ZodType>(schema: S) =>
  z.union([schema, z.array(schema)]).transform((value) => (Array.isArray(value) ? value[0] : value));
/** Their clock times sometimes come without a zone; they are UTC. */
const instant = (text: string) => new Date(/[zZ]|[+-]\d\d:\d\d$/.test(text) ? text : `${text}Z`).toISOString();
/** "http://…/id/measures/1029TH-level-stage-i-15_min-mASD" as "1029TH-level-stage-i-15_min-mASD". */
const lastPart = (url: string) => url.slice(url.lastIndexOf("/") + 1);

// ---- Flood warnings ----

const floodSchema = z.object({
  floodAreaID: z.string(),
  description: z.string(),
  /** 1 severe, 2 warning, 3 alert, 4 no longer in force. */
  severityLevel: z.number(),
  timeRaised: z.string().nullish(),
  floodArea: z.object({ county: z.string().nullish(), riverOrSea: z.string().nullish() }).nullish(),
});
export type EaFlood = z.infer<typeof floodSchema>;
const SEVERITIES = { 1: "severe", 2: "warning", 3: "alert" } as const;

export const fetchFloods = (signal?: AbortSignal) => fetchItems("/id/floods", z.array(floodSchema), signal);

const areaSchema = z.object({ lat: z.number(), long: z.number() });
/** The middle of a flood area. Areas don't move, so callers keep the answer. */
export async function fetchAreaPosition(id: string, signal?: AbortSignal): Promise<{ lon: number; lat: number }> {
  const area = await fetchItems(`/id/floodAreas/${encodeURIComponent(id)}`, areaSchema, signal);
  return { lon: area.long, lat: area.lat };
}

/** Warnings in force, in our own terms. Lifted ones are history, so they are left out. */
export function toWarnings(floods: EaFlood[], positions: ReadonlyMap<string, { lon: number; lat: number }>): FloodWarning[] {
  return floods.flatMap((flood) => {
    const severity = SEVERITIES[flood.severityLevel as keyof typeof SEVERITIES];
    if (!severity) return [];
    return [
      {
        id: flood.floodAreaID,
        severity,
        area: flood.description,
        county: flood.floodArea?.county ?? null,
        riverOrSea: flood.floodArea?.riverOrSea ?? null,
        raisedAt: flood.timeRaised ? instant(flood.timeRaised) : null,
        position: positions.get(flood.floodAreaID) ?? null,
      },
    ];
  });
}

// ---- River stations and their levels ----

const stationSchema = z.object({
  stationReference: oneOf(z.string()),
  label: oneOf(z.string()).nullish(),
  riverName: oneOf(z.string()).nullish(),
  lat: oneOf(z.number()).nullish(),
  long: oneOf(z.number()).nullish(),
  status: oneOf(z.string()).nullish(),
  stageScale: z
    .union([z.string(), z.object({ typicalRangeHigh: z.number().nullish(), typicalRangeLow: z.number().nullish() })])
    .nullish(),
  // One series is given alone, several as a list, none as nothing at all.
  measures: z.preprocess(
    (value) => (Array.isArray(value) ? value : value ? [value] : []),
    z.array(z.object({ "@id": z.string(), parameter: z.string().nullish(), qualifier: z.string().nullish() })),
  ),
});
export type EaStation = z.infer<typeof stationSchema>;

export const fetchStations = (signal?: AbortSignal) =>
  fetchItems("/id/stations?parameter=level&_view=full&_limit=10000", z.array(stationSchema), signal);

/**
 * The stations we can say something about: on a river, working, with a
 * known position and a usual range. Each comes with the code of the series
 * that carries its river level, which is how readings are matched to it.
 */
export function toStations(stations: EaStation[]): { station: Station; measure: string }[] {
  const seen = new Set<string>();
  return stations.flatMap((raw) => {
    const scale = typeof raw.stageScale === "object" ? raw.stageScale : null;
    const [low, high] = [scale?.typicalRangeLow, scale?.typicalRangeHigh];
    const stage = raw.measures.find((measure) => measure.parameter === "level" && measure.qualifier === "Stage");
    const closed = raw.status && !raw.status.endsWith("statusActive");
    if (!stage || closed || raw.lat == null || raw.long == null || low == null || high == null || !(high > low)) return [];
    if (!raw.stationReference || seen.has(raw.stationReference)) return [];
    seen.add(raw.stationReference);
    return [
      {
        station: {
          id: raw.stationReference,
          name: raw.label ?? raw.stationReference,
          river: raw.riverName ?? null,
          lon: raw.long,
          lat: raw.lat,
          typicalLow: low,
          typicalHigh: high,
        },
        measure: lastPart(stage["@id"]),
      },
    ];
  });
}

const readingSchema = z.object({
  measure: z.string(),
  dateTime: z.string(),
  // Now and then a reading is a pair of values; those are not worth guessing at.
  value: z.unknown(),
});
export type EaReading = z.infer<typeof readingSchema>;

export const fetchLatest = (parameter: "level" | "rainfall", signal?: AbortSignal) =>
  fetchItems(`/data/readings?latest&parameter=${parameter}&_limit=10000`, z.array(readingSchema), signal);

/** The newest level at each station we know, matched by the series it came from. */
export function toLevels(readings: EaReading[], stationByMeasure: ReadonlyMap<string, string>): Reading[] {
  return readings.flatMap((reading) => {
    const id = stationByMeasure.get(lastPart(reading.measure));
    return id && typeof reading.value === "number" && Number.isFinite(reading.value)
      ? [{ id, level: reading.value, measuredAt: instant(reading.dateTime) }]
      : [];
  });
}

// ---- Rain ----

/** A gauge reporting more than this in 15 minutes is faulty, not wet. */
const IMPOSSIBLE_MM = 60;

/**
 * Rain in the newest 15-minute window that most gauges have reported for.
 * Gauges report at slightly different moments, so the very newest window is
 * often only partly filled. Null when there are no usable readings.
 */
export function toRainfall(readings: EaReading[]): Rainfall | null {
  const windows = new Map<string, number[]>();
  for (const reading of readings) {
    if (typeof reading.value !== "number" || reading.value < 0 || reading.value > IMPOSSIBLE_MM) continue;
    const at = instant(reading.dateTime);
    windows.set(at, [...(windows.get(at) ?? []), reading.value]);
  }
  const fullest = Math.max(0, ...[...windows.values()].map((values) => values.length));
  const newest = [...windows].filter(([, values]) => values.length >= fullest / 2).sort(([a], [b]) => b.localeCompare(a))[0];
  if (!newest) return null;
  const [measuredAt, values] = newest;
  return {
    measuredAt,
    gauges: values.length,
    raining: values.filter((mm) => mm > 0).length,
    meanMm: values.reduce((sum, mm) => sum + mm, 0) / values.length,
    maxMm: Math.max(...values),
  };
}
