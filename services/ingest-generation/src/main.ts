import { frequencyUpdated, generationUpdated, solarUpdated, stationsUpdated } from "@britain-power/events";
import { pollEvery, runService } from "@britain-power/service-kit";
import { z } from "zod";
import { fetchFuelInst, toReadings } from "./elexon.ts";
import { fetchFrequency, toSamples } from "./frequency.ts";
import { fetchPvLive, solarVersion, toSolar } from "./solar.ts";
import { fetchInstructions, fetchPlans, toStationOutput } from "./stations.ts";

const config = z
  .object({
    /** Elexon publishes every five minutes; polling more often finds new data sooner. */
    POLL_INTERVAL_MS: z.coerce.number().int().positive().default(120_000),
    /** The solar estimate changes every half hour. */
    SOLAR_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(300_000),
    /** Station plans change within a half-hour as units ramp up and down. */
    STATIONS_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(300_000),
    /** A new frequency sample arrives every 15 seconds. */
    FREQUENCY_POLL_INTERVAL_MS: z.coerce.number().int().positive().default(60_000),
    /** How far back to fetch when starting with no history, or after a long gap. */
    BACKFILL_HOURS: z.coerce.number().positive().default(24),
  })
  .parse(process.env);

const HOUR_MS = 60 * 60 * 1000;
/** How far back the solar estimate is still being revised. */
const SOLAR_REVISION_MS = 3 * HOUR_MS;

await runService("ingest-generation", async (ctx) => {
  const earliest = () => Date.now() - config.BACKFILL_HOURS * HOUR_MS;
  const warned = new Set<string>();

  // Resume from the last reading already on the bus, so a restart neither
  // repeats nor skips readings. The bus holds this state; the service holds none.
  const [last, lastSolar, lastFrequency] = await Promise.all([
    ctx.lastEvent(generationUpdated),
    ctx.lastEvent(solarUpdated),
    ctx.lastEvent(frequencyUpdated),
  ]);
  ctx.log("resuming", {
    after: last?.data.measuredAt ?? null,
    solarFrom: lastSolar?.data.periodStart ?? null,
  });

  let lastMeasuredAt = last ? Date.parse(last.data.measuredAt) : 0;
  const pollFuelMix = async () => {
    const from = new Date(Math.max(lastMeasuredAt, earliest()));
    const rows = await fetchFuelInst(from, new Date(Date.now() + 60_000), ctx.signal);
    const fresh = toReadings(rows, (code) => {
      if (warned.has(code)) return;
      warned.add(code);
      ctx.log("unknown fuel code counted as other", { code });
    }).filter((reading) => Date.parse(reading.measuredAt) > lastMeasuredAt);

    for (const reading of fresh) {
      await ctx.publish(generationUpdated, reading, { dedupeKey: reading.measuredAt });
      lastMeasuredAt = Date.parse(reading.measuredAt);
    }
    if (fresh.length > 0) {
      ctx.log("published", { count: fresh.length, latest: fresh.at(-1)?.measuredAt });
    }
  };

  // A solar estimate is revised for a few hours, so recent periods are
  // re-read each time and published again only if they changed.
  let solarFrom = lastSolar ? Date.parse(lastSolar.data.periodStart) : 0;
  const published = new Map<string, string>();
  if (lastSolar) published.set(lastSolar.data.periodStart, solarVersion(lastSolar.data));
  const pollSolar = async () => {
    const from = new Date(Math.max(solarFrom - SOLAR_REVISION_MS, earliest()));
    const readings = toSolar(await fetchPvLive(from, new Date(), ctx.signal));
    let count = 0;
    for (const reading of readings) {
      const version = solarVersion(reading);
      if (published.get(reading.periodStart) === version) continue;
      await ctx.publish(solarUpdated, reading, { dedupeKey: version });
      published.set(reading.periodStart, version);
      solarFrom = Math.max(solarFrom, Date.parse(reading.periodStart));
      count++;
    }
    for (const period of published.keys()) {
      if (Date.parse(period) < solarFrom - 2 * SOLAR_REVISION_MS) published.delete(period);
    }
    if (count > 0) ctx.log("published solar", { count });
  };

  // A snapshot of the present, so there is nothing to resume or backfill.
  const pollStations = async () => {
    const at = new Date(Math.floor(Date.now() / 60_000) * 60_000);
    // Both or neither: plans without the instructions would show a farm that has been turned off as running.
    const [plans, instructions] = await Promise.all([fetchPlans(at, ctx.signal), fetchInstructions(at, ctx.signal)]);
    const output = toStationOutput(plans, at, undefined, instructions);
    if (output) await ctx.publish(stationsUpdated, output, { dedupeKey: output.measuredAt });
  };

  // Only the last hour of frequency is ever shown, so that is all a restart fetches.
  let lastSampleAt = lastFrequency ? Date.parse(lastFrequency.data.samples.at(-1)!.measuredAt) : 0;
  const pollFrequency = async () => {
    const from = new Date(Math.max(lastSampleAt, Date.now() - HOUR_MS));
    const samples = toSamples(await fetchFrequency(from, new Date(), ctx.signal)).filter(
      (sample) => Date.parse(sample.measuredAt) > lastSampleAt,
    );
    const newest = samples.at(-1);
    if (!newest) return;
    await ctx.publish(frequencyUpdated, { samples }, { dedupeKey: newest.measuredAt });
    lastSampleAt = Date.parse(newest.measuredAt);
  };

  // The feeds fail independently: one being down does not delay the others.
  await Promise.all([
    pollEvery(ctx, { name: "station output", intervalMs: config.STATIONS_POLL_INTERVAL_MS }, pollStations),
    pollEvery(ctx, { name: "frequency", intervalMs: config.FREQUENCY_POLL_INTERVAL_MS }, pollFrequency),
    pollEvery(ctx, { name: "fuel mix", intervalMs: config.POLL_INTERVAL_MS }, pollFuelMix),
    pollEvery(ctx, { name: "solar", intervalMs: config.SOLAR_POLL_INTERVAL_MS }, pollSolar),
  ]);
});
