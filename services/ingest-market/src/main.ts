import { marketCarbonUpdated, marketHouseholdUpdated, marketPriceUpdated } from "@britain-power/events";
import { pollEvery, runService } from "@britain-power/service-kit";
import { z } from "zod";
import { carbonVersion, fetchCarbon, toCarbon } from "./carbon.ts";
import { fetchAgileRates, toHouseholdPrices } from "./household.ts";
import { fetchMarketIndex, toPrices } from "./price.ts";

const config = z
  .object({
    /** All three feeds change every half hour or less often. */
    POLL_INTERVAL_MS: z.coerce.number().int().positive().default(300_000),
    /** How far back to fetch when starting with no history, or after a long gap. */
    BACKFILL_HOURS: z.coerce.number().positive().default(24),
  })
  .parse(process.env);

const HOUR_MS = 60 * 60 * 1000;

await runService("ingest-market", async (ctx) => {
  const earliest = () => Date.now() - config.BACKFILL_HOURS * HOUR_MS;
  const [lastPrice, lastCarbon, lastHousehold] = await Promise.all([
    ctx.lastEvent(marketPriceUpdated),
    ctx.lastEvent(marketCarbonUpdated),
    ctx.lastEvent(marketHouseholdUpdated),
  ]);
  ctx.log("resuming", {
    priceAfter: lastPrice?.data.periodStart ?? null,
    carbonFrom: lastCarbon?.data.periodStart ?? null,
    householdAfter: lastHousehold?.data.periodStart ?? null,
  });

  // A price is final once published, so remembering the newest period is enough.
  let lastPricePeriod = lastPrice ? Date.parse(lastPrice.data.periodStart) : 0;
  const pollPrice = async () => {
    const from = new Date(Math.max(lastPricePeriod, earliest()));
    const rows = await fetchMarketIndex(from, new Date(Date.now() + HOUR_MS), ctx.signal);
    const fresh = toPrices(rows).filter((p) => Date.parse(p.periodStart) > lastPricePeriod);
    for (const price of fresh) {
      await ctx.publish(marketPriceUpdated, price, { dedupeKey: price.periodStart });
      lastPricePeriod = Date.parse(price.periodStart);
    }
    if (fresh.length > 0) ctx.log("published prices", { count: fresh.length });
  };

  // A carbon figure is revised when the measured value arrives, so recent
  // periods are re-read each time and published again only if they changed.
  let carbonFrom = lastCarbon ? Date.parse(lastCarbon.data.periodStart) : 0;
  const published = new Map<string, string>();
  if (lastCarbon) published.set(lastCarbon.data.periodStart, carbonVersion(lastCarbon.data));
  const pollCarbon = async () => {
    const from = new Date(Math.max(carbonFrom - HOUR_MS, earliest()));
    const readings = toCarbon(await fetchCarbon(from, new Date(), ctx.signal));
    let count = 0;
    for (const reading of readings) {
      const version = carbonVersion(reading);
      if (published.get(reading.periodStart) === version) continue;
      await ctx.publish(marketCarbonUpdated, reading, { dedupeKey: version });
      published.set(reading.periodStart, version);
      carbonFrom = Math.max(carbonFrom, Date.parse(reading.periodStart));
      count++;
    }
    for (const period of published.keys()) {
      if (Date.parse(period) < carbonFrom - 2 * HOUR_MS) published.delete(period);
    }
    if (count > 0) ctx.log("published carbon", { count });
  };

  // Household prices are final too, and arrive a day at a time, reaching into tomorrow.
  let lastHouseholdPeriod = lastHousehold ? Date.parse(lastHousehold.data.periodStart) : 0;
  const pollHousehold = async () => {
    const from = new Date(Math.max(lastHouseholdPeriod, earliest()));
    const fresh = toHouseholdPrices(await fetchAgileRates(from, ctx.signal)).filter(
      (p) => Date.parse(p.periodStart) > lastHouseholdPeriod,
    );
    for (const price of fresh) {
      await ctx.publish(marketHouseholdUpdated, price, { dedupeKey: price.periodStart });
      lastHouseholdPeriod = Date.parse(price.periodStart);
    }
    if (fresh.length > 0) ctx.log("published household prices", { count: fresh.length });
  };

  // The feeds fail independently: one being down does not delay the others.
  const intervalMs = config.POLL_INTERVAL_MS;
  await Promise.all([
    pollEvery(ctx, { name: "price", intervalMs }, pollPrice),
    pollEvery(ctx, { name: "carbon", intervalMs }, pollCarbon),
    pollEvery(ctx, { name: "household price", intervalMs }, pollHousehold),
  ]);
});
