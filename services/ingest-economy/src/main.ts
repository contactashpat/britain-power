import { economyIndicatorUpdated, type DataOf } from "@britain-power/events";
import { pollEvery, runService } from "@britain-power/service-kit";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { fetchBank, fetchOns, ONS_SERIES, toBankUpdates, toOnsUpdate } from "./sources.ts";

const hours = (n: number) => n * 3_600_000;

const config = z
  .object({
    /** The Bank adds a day's figures the next morning. */
    BANK_INTERVAL_MS: z.coerce.number().int().positive().default(hours(3)),
    /** The ONS publishes each series about once a month, at 7 in the morning. */
    ONS_INTERVAL_MS: z.coerce.number().int().positive().default(hours(6)),
    /** A pause between ONS requests, to be a polite caller. */
    ONS_GAP_MS: z.coerce.number().int().nonnegative().default(3_000),
    /** How far back to read. Daily figures are kept shorter: there are 250 a year. */
    DAILY_YEARS: z.coerce.number().int().positive().default(5),
    SLOW_YEARS: z.coerce.number().int().positive().default(20),
  })
  .parse(process.env);

/** The first of January, `years` before this year. */
const since = (years: number) => `${new Date().getUTCFullYear() - years}-01-01`;

await runService("ingest-economy", async (ctx) => {
  // The newest figure is in the key, so an unchanged series within the stream's memory is published once.
  const publish = (update: DataOf<typeof economyIndicatorUpdated>) => {
    const newest = update.points.at(-1)!;
    return ctx.publish(economyIndicatorUpdated, update, {
      dedupeKey: `economy|${update.indicator}|${newest.period}|${newest.value}|${update.releasedOn ?? ""}`,
    });
  };

  await Promise.all([
    pollEvery(ctx, { name: "Bank of England daily figures", intervalMs: config.BANK_INTERVAL_MS }, async () => {
      const updates = toBankUpdates(await fetchBank(since(config.DAILY_YEARS), ctx.signal));
      if (updates.length === 0) throw new Error("the Bank's table held no figures");
      for (const update of updates) await publish(update);
      ctx.log("published Bank of England figures", Object.fromEntries(updates.map((update) => [update.indicator, update.points.at(-1)!.period])));
    }),

    pollEvery(ctx, { name: "Office for National Statistics figures", intervalMs: config.ONS_INTERVAL_MS }, async () => {
      const failed: string[] = [];
      for (const series of ONS_SERIES) {
        if (ctx.signal.aborted) return;
        try {
          const update = toOnsUpdate(series, await fetchOns(series, ctx.signal), since(config.SLOW_YEARS));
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
