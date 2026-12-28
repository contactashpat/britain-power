import { economyIndicatorUpdated, type DataOf } from "@britain-power/events";
import { pollEvery, runService } from "@britain-power/service-kit";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { fetchBank, fetchOnsSeries, inChunks, ONS_SERIES, toBankUpdates, toOnsUpdate } from "./sources.ts";

const hours = (n: number) => n * 3_600_000;

const config = z
  .object({
    /** The Bank adds a day's figures the next morning. */
    BANK_INTERVAL_MS: z.coerce.number().int().positive().default(hours(3)),
    /** The ONS publishes each series about once a month, at 7 in the morning. */
    ONS_INTERVAL_MS: z.coerce.number().int().positive().default(hours(6)),
    /** A pause between ONS requests, to be a polite caller. */
    ONS_GAP_MS: z.coerce.number().int().nonnegative().default(3_000),
    /** How far back the frequent read of daily figures goes: recent days are the ones that get corrected. */
    DAILY_YEARS: z.coerce.number().int().positive().default(5),
    /** The Bank's daily series start in 1975. All of it is read again once a day, which is plenty for figures that old. */
    BANK_HISTORY_FROM: z.iso.date().default("1975-01-01"),
    BANK_HISTORY_INTERVAL_MS: z.coerce.number().int().positive().default(hours(24)),
    /** The ONS sends a whole series in one answer, so all of it is kept: the oldest starts in 1955. */
    SLOW_YEARS: z.coerce.number().int().positive().default(100),
    /** The most figures to put in one event. */
    CHUNK_POINTS: z.coerce.number().int().positive().default(2_500),
  })
  .parse(process.env);

/** The first of January, `years` before this year. */
const since = (years: number) => `${new Date().getUTCFullYear() - years}-01-01`;

await runService("ingest-economy", async (ctx) => {
  // The stretch covered and the newest figure are in the key, so an unchanged series within the stream's memory is published once.
  const publish = async (update: DataOf<typeof economyIndicatorUpdated>) => {
    for (const chunk of inChunks(update, config.CHUNK_POINTS)) {
      const [oldest, newest] = [chunk.points[0]!, chunk.points.at(-1)!];
      await ctx.publish(economyIndicatorUpdated, chunk, {
        dedupeKey: `economy|${chunk.indicator}|${oldest.period}|${newest.period}|${newest.value}|${chunk.releasedOn ?? ""}`,
      });
    }
  };

  await Promise.all([
    pollEvery(ctx, { name: "Bank of England daily figures", intervalMs: config.BANK_INTERVAL_MS }, async () => {
      const updates = toBankUpdates(await fetchBank(since(config.DAILY_YEARS), ctx.signal));
      if (updates.length === 0) throw new Error("the Bank's table held no figures");
      for (const update of updates) await publish(update);
      ctx.log("published Bank of England figures", Object.fromEntries(updates.map((update) => [update.indicator, update.points.at(-1)!.period])));
    }),

    pollEvery(ctx, { name: "Bank of England long history", intervalMs: config.BANK_HISTORY_INTERVAL_MS }, async () => {
      const updates = toBankUpdates(await fetchBank(config.BANK_HISTORY_FROM, ctx.signal));
      if (updates.length === 0) throw new Error("the Bank's table held no figures");
      for (const update of updates) await publish(update);
      ctx.log("published Bank of England history", Object.fromEntries(updates.map((update) => [update.indicator, `${update.points.length} days from ${update.points[0]!.period}`])));
    }),

    pollEvery(ctx, { name: "Office for National Statistics figures", intervalMs: config.ONS_INTERVAL_MS }, async () => {
      const failed: string[] = [];
      for (const series of ONS_SERIES) {
        if (ctx.signal.aborted) return;
        try {
          const update = toOnsUpdate(series, await fetchOnsSeries(series, ctx.signal), since(config.SLOW_YEARS));
          if (!update) throw new Error("no figures in the answer");
          await publish(update);
          ctx.log("published ONS figures", { indicator: update.indicator, newest: update.points.at(-1)!.period, released: update.releasedOn });
        } catch (error) {
          failed.push(series.indicator);
          ctx.log("could not read ONS series", { indicator: series.indicator, error: String(error) });
        }
        await sleep(config.ONS_GAP_MS, undefined, { signal: ctx.signal }).catch(() => {});
      }
      if (failed.length > 0) throw new Error(`could not read ${failed.join(", ")}`);
    }),
  ]);
});
