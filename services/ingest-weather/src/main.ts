import { weatherObserved, weatherWarningsUpdated } from "@britain-power/events";
import { pollEvery, runService } from "@britain-power/service-kit";
import { z } from "zod";
import { fetchWarningsFeed, toWarnings } from "./met-office.ts";
import { fetchCurrent, toObservation } from "./open-meteo.ts";
import { PLACES } from "./places.ts";

const config = z
  .object({
    /** Open-Meteo refreshes its current weather every 15 minutes. */
    POLL_INTERVAL_MS: z.coerce.number().int().positive().default(900_000),
  })
  .parse(process.env);

await runService("ingest-weather", async (ctx) => {
  await Promise.all([
    pollEvery(ctx, { name: "weather", intervalMs: config.POLL_INTERVAL_MS }, async () => {
      const observation = toObservation(PLACES, await fetchCurrent(PLACES, ctx.signal));
      await ctx.publish(weatherObserved, observation, { dedupeKey: `weather|${observation.measuredAt}` });
      ctx.log("published weather", { measuredAt: observation.measuredAt, places: observation.places.length });
    }),

    pollEvery(ctx, { name: "weather warnings", intervalMs: config.POLL_INTERVAL_MS }, async () => {
      const observedAt = new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString();
      const { warnings, skipped } = toWarnings(await fetchWarningsFeed(ctx.signal));
      await ctx.publish(weatherWarningsUpdated, { observedAt, warnings }, { dedupeKey: `weather-warnings|${observedAt}` });
      ctx.log("published weather warnings", { count: warnings.length, skipped });
    }),
  ]);
});
