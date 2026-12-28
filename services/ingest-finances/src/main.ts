import { financesIndicatorUpdated } from "@britain-power/events";
import { fetchOns } from "@britain-power/ons";
import { pollEvery, runService } from "@britain-power/service-kit";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { FINANCES_SERIES, pathOf, toFinancesUpdate } from "./series.ts";

const config = z
  .object({
    /** The ONS publishes the public finances once a month, at 7 in the morning. */
    INTERVAL_MS: z.coerce.number().int().positive().default(6 * 3_600_000),
    /** A pause between requests, to be a polite caller. */
    GAP_MS: z.coerce.number().int().nonnegative().default(3_000),
  })
  .parse(process.env);

await runService("ingest-finances", async (ctx) => {
  await pollEvery(ctx, { name: "public finances from the Office for National Statistics", intervalMs: config.INTERVAL_MS }, async () => {
    const failed: string[] = [];
    for (const series of FINANCES_SERIES) {
      try {
        const answers = [];
        for (const code of series.codes) {
          if (ctx.signal.aborted) return;
          answers.push(await fetchOns(pathOf(code), ctx.signal));
          await sleep(config.GAP_MS, undefined, { signal: ctx.signal }).catch(() => {});
        }
        const update = toFinancesUpdate(series, answers);
        if (!update) throw new Error("no figures in the answer");
        const newest = update.points.at(-1)!;
        // The newest figure is in the key, so an unchanged series within the stream's memory is published once.
        await ctx.publish(financesIndicatorUpdated, update, {
          dedupeKey: `finances|${update.indicator}|${newest.period}|${newest.value}|${update.points.length}|${update.releasedOn ?? ""}`,
        });
        ctx.log("published public finances", { indicator: update.indicator, newest: newest.period, value: newest.value, months: update.points.length });
      } catch (error) {
        failed.push(series.indicator);
        ctx.log("could not read public finances series", { indicator: series.indicator, error: String(error) });
      }
    }
    if (failed.length > 0) throw new Error(`could not read ${failed.join(", ")}`);
  });
});
