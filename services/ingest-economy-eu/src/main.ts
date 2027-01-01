import { economyIndicatorUpdated, inChunks, type DataOf } from "@britain-power/events";
import { pollEvery, runService } from "@britain-power/service-kit";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import {
  EURO_COUNTRIES,
  EUROPEAN_COUNTRIES,
  eurostatSeries,
  fetchBundesbank,
  fetchEcb,
  fetchEurostat,
  fetchNationalbanken,
  fetchNorgesBankRate,
  fetchNorgesBankYield,
  fetchRiksbank,
  toBundesbankUpdate,
  toEcbUpdate,
  toEurostatUpdate,
  toNationalbankenUpdate,
  toNorgesBankUpdate,
  toRiksbankUpdate,
} from "./sources.ts";

const hours = (n: number) => n * 3_600_000;

const config = z
  .object({
    /** Eurostat's figures are monthly or quarterly, and it updates its tables at 11 in the morning and 11 at night. */
    EUROSTAT_INTERVAL_MS: z.coerce.number().int().positive().default(hours(12)),
    /** Daily figures arrive the next working day. Each comes whole in one answer, so there is no separate read of the history. */
    DAILY_INTERVAL_MS: z.coerce.number().int().positive().default(hours(6)),
    /** A pause between requests to the same publisher, to be a polite caller. */
    GAP_MS: z.coerce.number().int().nonnegative().default(2_000),
    /** The most figures to put in one event. */
    CHUNK_POINTS: z.coerce.number().int().positive().default(2_500),
  })
  .parse(process.env);

await runService("ingest-economy-eu", async (ctx) => {
  // The stretch covered and the newest figure are in the key, so an unchanged series within the stream's memory is published once.
  const publish = async (update: DataOf<typeof economyIndicatorUpdated> | null, source: string) => {
    if (!update) throw new Error(`${source} held no figures`);
    for (const chunk of inChunks(update, config.CHUNK_POINTS)) {
      const [oldest, newest] = [chunk.points[0]!, chunk.points.at(-1)!];
      await ctx.publish(economyIndicatorUpdated, chunk, {
        dedupeKey: `economy|${chunk.country}|${chunk.indicator}|${oldest.period}|${newest.period}|${newest.value}|${chunk.releasedOn ?? ""}`,
      });
    }
    const newest = update.points.at(-1)!;
    ctx.log("published figures", { country: update.country, indicator: update.indicator, newest: newest.period, value: newest.value, figures: update.points.length, from: update.points[0]!.period });
  };

  await Promise.all([
    pollEvery(ctx, { name: "Eurostat figures", intervalMs: config.EUROSTAT_INTERVAL_MS }, async () => {
      const failed: string[] = [];
      for (const series of EUROPEAN_COUNTRIES.flatMap(eurostatSeries)) {
        if (ctx.signal.aborted) return;
        try {
          await publish(toEurostatUpdate(series, await fetchEurostat(series, ctx.signal)), `Eurostat's ${series.dataset}`);
        } catch (error) {
          failed.push(`${series.country} ${series.indicator}`);
          ctx.log("could not read Eurostat series", { country: series.country, indicator: series.indicator, error: String(error) });
        }
        await sleep(config.GAP_MS, undefined, { signal: ctx.signal }).catch(() => {});
      }
      if (failed.length > 0) throw new Error(`could not read ${failed.join(", ")}`);
    }),

    pollEvery(ctx, { name: "European Central Bank rate", intervalMs: config.DAILY_INTERVAL_MS }, async () => {
      const table = await fetchEcb(ctx.signal);
      for (const country of EURO_COUNTRIES) await publish(toEcbUpdate(table, new Date().toISOString().slice(0, 10), country), "the central bank's table");
    }),

    pollEvery(ctx, { name: "Riksbank rate", intervalMs: config.DAILY_INTERVAL_MS }, async () => {
      await publish(toRiksbankUpdate(await fetchRiksbank(ctx.signal)), "the Riksbank's answer");
    }),

    pollEvery(ctx, { name: "Nationalbanken rate", intervalMs: config.DAILY_INTERVAL_MS }, async () => {
      await publish(toNationalbankenUpdate(await fetchNationalbanken(ctx.signal), new Date().toISOString().slice(0, 10)), "Danmarks Nationalbank's answer");
    }),

    pollEvery(ctx, { name: "Norges Bank rate", intervalMs: config.DAILY_INTERVAL_MS }, async () => {
      await publish(toNorgesBankUpdate(await fetchNorgesBankRate(ctx.signal), "bankRate"), "Norges Bank's rate table");
    }),

    pollEvery(ctx, { name: "Norges Bank bond yields", intervalMs: config.DAILY_INTERVAL_MS }, async () => {
      await publish(toNorgesBankUpdate(await fetchNorgesBankYield(ctx.signal), "giltYield10y"), "Norges Bank's yield table");
    }),

    pollEvery(ctx, { name: "Bundesbank bond yields", intervalMs: config.DAILY_INTERVAL_MS }, async () => {
      await publish(toBundesbankUpdate(await fetchBundesbank(ctx.signal)), "the Bundesbank's table");
    }),
  ]);
});
