import { gasDailyUpdated, gasFlowsUpdated } from "@britain-power/events";
import { GAS_ENTRY_POINTS } from "@britain-power/gas-network";
import { pollEvery, runService } from "@britain-power/service-kit";
import { z } from "zod";
import { fetchDaily, fetchLatestFlows, toDaily, toFlows } from "./national-gas.ts";

const config = z
  .object({
    /** National Gas republishes its live flows about every 12 minutes. */
    FLOWS_INTERVAL_MS: z.coerce.number().int().positive().default(600_000),
    /** The daily figures change a handful of times a day. */
    DAILY_INTERVAL_MS: z.coerce.number().int().positive().default(3_600_000),
  })
  .parse(process.env);

await runService("ingest-gas", async (ctx) => {
  await Promise.all([
    pollEvery(ctx, { name: "National Gas live flows", intervalMs: config.FLOWS_INTERVAL_MS }, async () => {
      const flows = toFlows(await fetchLatestFlows(ctx.signal), GAS_ENTRY_POINTS);
      if (!flows) throw new Error("the live flows file held no complete reading");
      // The same reading fetched twice is published once.
      await ctx.publish(gasFlowsUpdated, flows, { dedupeKey: `gas-flows|${flows.measuredAt}` });
      ctx.log("published gas flows", { measuredAt: flows.measuredAt, supply: Math.round(flows.supplyMcmPerDay) });
    }),

    pollEvery(ctx, { name: "National Gas daily figures", intervalMs: config.DAILY_INTERVAL_MS }, async () => {
      const now = new Date();
      const observedAt = new Date(Math.floor(now.getTime() / 60_000) * 60_000).toISOString();
      const daily = toDaily(await fetchDaily(now, ctx.signal), observedAt);
      await ctx.publish(gasDailyUpdated, daily, { dedupeKey: `gas-daily|${observedAt}` });
      ctx.log("published gas daily figures", { price: daily.price?.gasDay, storage: daily.storage?.gasDay });
    }),
  ]);
});
