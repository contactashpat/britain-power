import { economyIndicatorUpdated, inChunks, type DataOf } from "@britain-power/events";
import { pollEvery, runService } from "@britain-power/service-kit";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { fetchBls, fetchFed, fetchGrowth, fetchTreasury, mayHaveNoTable, toBlsUpdates, toFedUpdate, toGrowthUpdate, toTreasuryUpdate, yearWindows } from "./sources.ts";

const hours = (n: number) => n * 3_600_000;

const config = z
  .object({
    /**
     * The Bureau of Labor Statistics publishes monthly and takes 25 requests
     * a day from a caller without a key. Each read is one request per ten
     * years, so reading from 1990 twice a day uses eight.
     */
    BLS_INTERVAL_MS: z.coerce.number().int().positive().default(hours(12)),
    BLS_FROM_YEAR: z.coerce.number().int().default(1990),
    /** Daily figures arrive the next working day. */
    DAILY_INTERVAL_MS: z.coerce.number().int().positive().default(hours(6)),
    /** The Federal Reserve's rate is published from July 2000, and all of it comes in one answer. */
    FED_FROM: z.iso.date().default("2000-07-03"),
    /** Bond yields come a year at a time, from 1990. Past years don't change, so they are read once a week. */
    TREASURY_FROM_YEAR: z.coerce.number().int().default(1990),
    TREASURY_HISTORY_INTERVAL_MS: z.coerce.number().int().positive().default(hours(24 * 7)),
    /** Growth is published quarterly and revised monthly. */
    GROWTH_INTERVAL_MS: z.coerce.number().int().positive().default(hours(12)),
    GROWTH_FROM_YEAR: z.coerce.number().int().default(1955),
    /** A pause between requests to the same publisher, to be a polite caller. */
    GAP_MS: z.coerce.number().int().nonnegative().default(2_000),
    /** The most figures to put in one event. */
    CHUNK_POINTS: z.coerce.number().int().positive().default(2_500),
  })
  .parse(process.env);

await runService("ingest-economy-us", async (ctx) => {
  const thisYear = () => new Date().getUTCFullYear();
  const pause = () => sleep(config.GAP_MS, undefined, { signal: ctx.signal }).catch(() => {});

  // The stretch covered and the newest figure are in the key, so an unchanged series within the stream's memory is published once.
  const publish = async (update: DataOf<typeof economyIndicatorUpdated> | null, source: string) => {
    if (!update) throw new Error(`${source} held no figures`);
    for (const chunk of inChunks(update, config.CHUNK_POINTS)) {
      const [oldest, newest] = [chunk.points[0]!, chunk.points.at(-1)!];
      await ctx.publish(economyIndicatorUpdated, chunk, {
        dedupeKey: `economy|${chunk.country}|${chunk.indicator}|${oldest.period}|${newest.period}|${newest.value}`,
      });
    }
    const newest = update.points.at(-1)!;
    ctx.log("published US figures", { indicator: update.indicator, newest: newest.period, value: newest.value, figures: update.points.length, from: update.points[0]!.period });
  };

  const treasuryYears = async (from: number) => {
    const tables: string[] = [];
    for (let year = from; year <= thisYear(); year++) {
      if (ctx.signal.aborted) return;
      const table = await fetchTreasury(year, ctx.signal);
      if (table !== null) tables.push(table);
      else if (!mayHaveNoTable(year, new Date().toISOString().slice(0, 10))) throw new Error(`the Treasury has no table for ${year}`);
      if (year < thisYear()) await pause();
    }
    await publish(toTreasuryUpdate(tables), "the Treasury's tables");
  };

  await Promise.all([
    pollEvery(ctx, { name: "Bureau of Labor Statistics figures", intervalMs: config.BLS_INTERVAL_MS }, async () => {
      const answers = [];
      for (const [start, end] of yearWindows(config.BLS_FROM_YEAR, thisYear())) {
        if (ctx.signal.aborted) return;
        answers.push(await fetchBls(start, end, ctx.signal));
        await pause();
      }
      const updates = toBlsUpdates(answers);
      if (updates.length === 0) throw new Error("the bureau's answers held no figures");
      for (const update of updates) await publish(update, "the bureau");
    }),

    pollEvery(ctx, { name: "Federal Reserve rate", intervalMs: config.DAILY_INTERVAL_MS }, async () => {
      await publish(toFedUpdate(await fetchFed(config.FED_FROM, ctx.signal)), "the New York Fed's answer");
    }),

    pollEvery(ctx, { name: "Treasury yields, this year and last", intervalMs: config.DAILY_INTERVAL_MS }, () => treasuryYears(thisYear() - 1)),

    pollEvery(ctx, { name: "Treasury yields, long history", intervalMs: config.TREASURY_HISTORY_INTERVAL_MS }, () => treasuryYears(config.TREASURY_FROM_YEAR)),

    pollEvery(ctx, { name: "growth from the OECD", intervalMs: config.GROWTH_INTERVAL_MS }, async () => {
      await publish(toGrowthUpdate(await fetchGrowth(config.GROWTH_FROM_YEAR, ctx.signal)), "the OECD's table");
    }),
  ]);
});
