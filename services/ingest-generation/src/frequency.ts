import type { DataOf, frequencyUpdated } from "@britain-power/events";
import { z } from "zod";

/** Elexon's system frequency feed: one sample every 15 seconds. */
const FREQ_URL = process.env.ELEXON_FREQ_URL ?? "https://data.elexon.co.uk/bmrs/api/v1/datasets/FREQ";
const REQUEST_TIMEOUT_MS = 20_000;

const responseSchema = z.object({
  data: z.array(z.object({ measurementTime: z.iso.datetime(), frequency: z.number() })),
});
export type FrequencyRow = z.infer<typeof responseSchema>["data"][number];
export type Sample = DataOf<typeof frequencyUpdated>["samples"][number];

export async function fetchFrequency(from: Date, to: Date, signal?: AbortSignal): Promise<FrequencyRow[]> {
  const url = new URL(FREQ_URL);
  url.searchParams.set("measurementDateTimeFrom", from.toISOString());
  url.searchParams.set("measurementDateTimeTo", to.toISOString());
  url.searchParams.set("format", "json");

  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.ok) throw new Error(`Elexon responded ${response.status}`);
  return responseSchema.parse(await response.json()).data;
}

/** Oldest first; the feed gives newest first. A reading of zero is a gap in the feed, not a blackout. */
export function toSamples(rows: FrequencyRow[]): Sample[] {
  return rows
    .filter((row) => row.frequency > 0)
    .map((row) => ({ measuredAt: new Date(row.measurementTime).toISOString(), hz: row.frequency }))
    .sort((a, b) => Date.parse(a.measuredAt) - Date.parse(b.measuredAt));
}
