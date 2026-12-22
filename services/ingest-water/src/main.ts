import {
  floodsUpdated,
  rainfallUpdated,
  RIVER_STATIONS_PER_EVENT,
  riverLevelsUpdated,
  riverStationsUpdated,
} from "@britain-power/events";
import { pollEvery, runService } from "@britain-power/service-kit";
import { z } from "zod";
import { fetchAreaPosition, fetchFloods, fetchLatest, fetchStations, toLevels, toRainfall, toStations, toWarnings } from "./environment-agency.ts";

const config = z
  .object({
    /** The agency's readings arrive every 15 minutes. */
    POLL_INTERVAL_MS: z.coerce.number().int().positive().default(900_000),
    /** Stations and their usual ranges change rarely. */
    STATIONS_INTERVAL_MS: z.coerce.number().int().positive().default(86_400_000),
  })
  .parse(process.env);

const minute = () => new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString();

await runService("ingest-water", async (ctx) => {
  /** Which station each series of readings belongs to. Empty until the station list has been read once. */
  let stationByMeasure = new Map<string, string>();
  let stationsReadAt = 0;
  /** Flood areas don't move, so each is looked up once. */
  const areaPositions = new Map<string, { lon: number; lat: number }>();

  /** Reads the station list, publishes it, and remembers which series belongs to which station. */
  const refreshStations = async () => {
    const stations = toStations(await fetchStations(ctx.signal));
    const day = minute().slice(0, 10);
    for (let from = 0; from < stations.length; from += RIVER_STATIONS_PER_EVENT) {
      const batch = stations.slice(from, from + RIVER_STATIONS_PER_EVENT).map((each) => each.station);
      await ctx.publish(riverStationsUpdated, { stations: batch }, { dedupeKey: `river-stations|${day}|${from}` });
    }
    stationByMeasure = new Map(stations.map((each) => [each.measure, each.station.id]));
    ctx.log("published river stations", { count: stations.length });
  };

  await Promise.all([
    pollEvery(ctx, { name: "river levels", intervalMs: config.POLL_INTERVAL_MS }, async () => {
      // Readings mean nothing until we know the stations, so the first poll fetches them itself.
      if (stationByMeasure.size === 0 || Date.now() - stationsReadAt > config.STATIONS_INTERVAL_MS) {
        await refreshStations();
        stationsReadAt = Date.now();
      }
      const observedAt = minute();
      const readings = toLevels(await fetchLatest("level", ctx.signal), stationByMeasure);
      if (readings.length === 0) throw new Error("no river levels matched a known station");
      await ctx.publish(riverLevelsUpdated, { observedAt, readings }, { dedupeKey: `river-levels|${observedAt}` });
      ctx.log("published river levels", { count: readings.length });
    }),

    pollEvery(ctx, { name: "flood warnings", intervalMs: config.POLL_INTERVAL_MS }, async () => {
      const observedAt = minute();
      const floods = await fetchFloods(ctx.signal);
      for (const flood of floods) {
        if (flood.severityLevel > 3 || areaPositions.has(flood.floodAreaID)) continue;
        // A warning without a position is still worth publishing; the next poll tries again.
        await fetchAreaPosition(flood.floodAreaID, ctx.signal)
          .then((position) => areaPositions.set(flood.floodAreaID, position))
          .catch((error) => ctx.log("could not place a flood area", { area: flood.floodAreaID, error: String(error) }));
      }
      const warnings = toWarnings(floods, areaPositions);
      await ctx.publish(floodsUpdated, { observedAt, warnings }, { dedupeKey: `floods|${observedAt}` });
      ctx.log("published flood warnings", { count: warnings.length });
    }),

    pollEvery(ctx, { name: "rainfall", intervalMs: config.POLL_INTERVAL_MS }, async () => {
      const rainfall = toRainfall(await fetchLatest("rainfall", ctx.signal));
      if (!rainfall) throw new Error("no usable rainfall readings");
      await ctx.publish(rainfallUpdated, rainfall, { dedupeKey: `rainfall|${rainfall.measuredAt}` });
      ctx.log("published rainfall", { measuredAt: rainfall.measuredAt, raining: rainfall.raining });
    }),
  ]);
});
