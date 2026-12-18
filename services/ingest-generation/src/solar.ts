import type { DataOf, solarUpdated } from "@britain-power/events";
import { z } from "zod";

/**
 * Sheffield Solar's PV_Live: an estimate of all solar output in Britain for
 * each half-hour. It is modelled from a sample of panels, not metered, and
 * the most recent periods are revised over the following hours.
 */
const PV_LIVE_URL = process.env.PV_LIVE_URL ?? "https://api.pvlive.uk/pvlive/api/v4/gsp/0";
const REQUEST_TIMEOUT_MS = 20_000;
const HALF_HOUR_MS = 30 * 60 * 1000;

/** Rows are arrays; `meta` names the columns. */
const responseSchema = z.object({
  meta: z.array(z.string()),
  data: z.array(z.array(z.unknown())),
});
export type PvLiveResponse = z.infer<typeof responseSchema>;
export type Solar = DataOf<typeof solarUpdated>;

export async function fetchPvLive(from: Date, to: Date, signal?: AbortSignal): Promise<PvLiveResponse> {
  const url = new URL(PV_LIVE_URL);
  url.searchParams.set("start", from.toISOString());
  url.searchParams.set("end", to.toISOString());

  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.ok) throw new Error(`PV_Live responded ${response.status}`);
  return responseSchema.parse(await response.json());
}

/**
 * Oldest first. PV_Live stamps each row with the end of its half-hour; ours
 * carry the start, like every other half-hourly event. Rows with no estimate
 * yet are left out, and a slightly negative estimate is treated as zero.
 */
export function toSolar({ meta, data }: PvLiveResponse): Solar[] {
  const timeColumn = meta.indexOf("datetime_gmt");
  const mwColumn = meta.indexOf("generation_mw");
  if (timeColumn < 0 || mwColumn < 0) throw new Error(`PV_Live columns changed: ${meta.join(", ")}`);

  const readings: Solar[] = [];
  for (const row of data) {
    const periodEnd = Date.parse(String(row[timeColumn]));
    const mw = row[mwColumn];
    if (Number.isNaN(periodEnd) || typeof mw !== "number") continue;
    readings.push({ periodStart: new Date(periodEnd - HALF_HOUR_MS).toISOString(), mw: Math.max(mw, 0) });
  }
  return readings.sort((a, b) => Date.parse(a.periodStart) - Date.parse(b.periodStart));
}

/** Changes whenever a period's estimate does, so a revision is published and a repeat is not. */
export const solarVersion = (s: Solar) => `${s.periodStart}|${s.mw}`;
