const MINUTE_MS = 60_000;
/** A half-hour average is taken to describe the middle of its half-hour. */
const TO_MIDPOINT_MS = 15 * MINUTE_MS;
/** How long the newest estimate stands in for the present before solar is called unknown. */
export const SOLAR_HOLD_MS = 90 * MINUTE_MS;

export interface SolarReading {
  periodStart: Date;
  mw: number;
}

/**
 * Estimated solar output at one moment, from half-hourly averages sorted
 * oldest first. Between two estimates it is interpolated. The feed runs
 * about half an hour behind, so after the newest estimate that value is
 * held for a while. Null when there is nothing near enough to go on.
 */
export function solarAt(readings: SolarReading[], time: number): number | null {
  let before: { at: number; mw: number } | undefined;
  for (const reading of readings) {
    const at = reading.periodStart.getTime() + TO_MIDPOINT_MS;
    if (at > time) {
      if (!before) return at - time <= TO_MIDPOINT_MS ? reading.mw : null;
      // A gap in the feed is not bridged: either side may be hours away.
      if (at - before.at > SOLAR_HOLD_MS) return time - before.at <= SOLAR_HOLD_MS ? before.mw : null;
      return before.mw + ((reading.mw - before.mw) * (time - before.at)) / (at - before.at);
    }
    before = { at, mw: reading.mw };
  }
  return before && time - before.at <= SOLAR_HOLD_MS ? before.mw : null;
}
