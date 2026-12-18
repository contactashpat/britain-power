import { CARBON_RATINGS, type DataOf, type marketCarbonUpdated } from "@britain-power/events";
import { z } from "zod";
import { getJson } from "./http.ts";

/** NESO's Carbon Intensity API: grams of CO2 per kWh for each half-hour. */
const CARBON_URL = "https://api.carbonintensity.org.uk/intensity";

const responseSchema = z.object({
  data: z.array(
    z.object({
      // Minute precision without seconds, e.g. "2026-12-18T12:00Z".
      from: z.string(),
      intensity: z.object({
        forecast: z.number().nullable(),
        actual: z.number().nullable(),
        index: z.string(),
      }),
    }),
  ),
});
export type CarbonRow = z.infer<typeof responseSchema>["data"][number];
export type Carbon = DataOf<typeof marketCarbonUpdated>;

/** The API wants minute precision: 2026-12-18T12:00Z. */
const toApiTime = (date: Date) => `${date.toISOString().slice(0, 16)}Z`;

export async function fetchCarbon(from: Date, to: Date, signal?: AbortSignal): Promise<CarbonRow[]> {
  const url = `${CARBON_URL}/${toApiTime(from)}/${toApiTime(to)}`;
  return responseSchema.parse(await getJson(url, signal)).data;
}

const isRating = (value: string): value is Carbon["rating"] =>
  (CARBON_RATINGS as readonly string[]).includes(value);

/** Oldest first. Rows with neither a forecast nor a known rating are left out. */
export function toCarbon(rows: CarbonRow[]): Carbon[] {
  const readings: Carbon[] = [];
  for (const { from, intensity } of rows) {
    const forecast = intensity.forecast ?? intensity.actual;
    if (forecast === null || !isRating(intensity.index)) continue;
    readings.push({
      periodStart: new Date(from).toISOString(),
      forecastGramsPerKwh: forecast,
      actualGramsPerKwh: intensity.actual,
      rating: intensity.index,
    });
  }
  return readings.sort((a, b) => Date.parse(a.periodStart) - Date.parse(b.periodStart));
}

/** Changes whenever a period's figures do, so a revision is published and a repeat is not. */
export const carbonVersion = (c: Carbon) =>
  `${c.periodStart}|${c.forecastGramsPerKwh}|${c.actualGramsPerKwh ?? "pending"}|${c.rating}`;
