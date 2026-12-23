import { EUROPE_COUNTRIES } from "@britain-power/europe-grid";
import { europeFlowsUpdated, europeGenerationUpdated, europePriceUpdated } from "@britain-power/events";
import { pollEvery, runService } from "@britain-power/service-kit";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { fetchCrossBorder, fetchPrices, fetchPublicPower, toFlows, toGeneration, toPrice } from "./energy-charts.ts";

const config = z
  .object({
    /** The figures move every 15 minutes but arrive an hour or more late, so there is no hurry. */
    POLL_INTERVAL_MS: z.coerce.number().int().positive().default(1_800_000),
    /** The source refuses callers who ask too quickly. */
    REQUEST_GAP_MS: z.coerce.number().int().nonnegative().default(15_000),
  })
  .parse(process.env);

await runService("ingest-europe", async (ctx) => {
  const pause = () => sleep(config.REQUEST_GAP_MS, undefined, { signal: ctx.signal }).catch(() => {});

  // One request at a time, in one queue: the source counts every request from us together.
  await pollEvery(ctx, { name: "European electricity", intervalMs: config.POLL_INTERVAL_MS }, async () => {
    const failed: string[] = [];
    let asked = 0;
    const attempt = async (what: string, country: string, read: () => Promise<void>) => {
      if (ctx.signal.aborted) return;
      asked++;
      await read().catch((error) => {
        failed.push(`${country} ${what}`);
        ctx.log(`could not read ${what}`, { country, error: String(error) });
      });
      await pause();
    };

    for (const country of EUROPE_COUNTRIES) {
      await attempt("generation", country.code, async () => {
        const generation = toGeneration(await fetchPublicPower(country.code, ctx.signal));
        if (!generation) throw new Error("no complete reading");
        await ctx.publish(
          europeGenerationUpdated,
          { country: country.code, ...generation },
          { dedupeKey: `europe-generation|${country.code}|${generation.measuredAt}` },
        );
      });
      await attempt("flows across borders", country.code, async () => {
        const flows = toFlows(await fetchCrossBorder(country.code, ctx.signal));
        if (flows.length === 0) throw new Error("no border has reported");
        const newest = flows.reduce((latest, flow) => (flow.measuredAt > latest ? flow.measuredAt : latest), "");
        await ctx.publish(europeFlowsUpdated, { country: country.code, flows }, { dedupeKey: `europe-flows|${country.code}|${newest}` });
      });
      const zone = country.priceZone;
      if (!zone) continue;
      await attempt("price", country.code, async () => {
        const price = toPrice(await fetchPrices(zone, ctx.signal), Date.now());
        if (!price) throw new Error("today's prices don't cover this moment");
        await ctx.publish(
          europePriceUpdated,
          { country: country.code, zone, ...price },
          { dedupeKey: `europe-price|${country.code}|${price.periodStart}` },
        );
      });
    }
    ctx.log("read European electricity", { asked, failed: failed.length });
    // One country failing is the source having a bad moment; most failing is a problem worth reporting.
    if (failed.length > asked / 2) throw new Error(`could not read ${failed.join(", ")}`);
  });
});
