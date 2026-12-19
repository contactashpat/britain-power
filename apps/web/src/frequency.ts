import type { Frequency } from "@britain-power/api-contract";

/** The control room keeps the grid between these; outside them is unusual. */
export const NORMAL_HZ = { low: 49.8, high: 50.2 };
const TENTH = 0.1;
const QUARTER_HOUR_MS = 15 * 60 * 1000;

/** One word for where the frequency sits, with what it means in plain terms. */
export function describeFrequency(hz: number): string {
  if (hz < NORMAL_HZ.low) return "Low: demand is well ahead of supply";
  if (hz > NORMAL_HZ.high) return "High: supply is well ahead of demand";
  return "Balanced";
}

/** Axis values a tenth of a hertz apart, always covering the normal band. */
export function frequencyTicks(points: Frequency["points"]): number[] {
  const values = points.map((point) => point.hz);
  const low = Math.min(NORMAL_HZ.low, Math.floor(Math.min(...values) / TENTH) * TENTH);
  const high = Math.max(NORMAL_HZ.high, Math.ceil(Math.max(...values) / TENTH) * TENTH);
  const ticks: number[] = [];
  for (let i = Math.round(low / TENTH); i <= Math.round(high / TENTH); i++) ticks.push(i / 10);
  // Every tenth is too many lines once the range is wide.
  return ticks.length > 7 ? ticks.filter((_, i) => i % 2 === 0) : ticks;
}

/** A label every quarter of an hour, counted back from the newest sample. */
export function agoTicks(first: number, last: number): { time: number; label: string }[] {
  const ticks = [{ time: last, label: "now" }];
  for (let time = last - QUARTER_HOUR_MS; time >= first; time -= QUARTER_HOUR_MS) {
    ticks.unshift({ time, label: `${Math.round((last - time) / 60_000)} min ago` });
  }
  return ticks;
}
