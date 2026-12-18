import type { DataOf, marketPriceUpdated } from "@britain-power/events";
import { z } from "zod";
import { getJson } from "./http.ts";

/**
 * Elexon's Market Index Data: the price of short-term wholesale trades for
 * each half-hour, reported separately by each exchange.
 */
const MARKET_INDEX_URL = "https://data.elexon.co.uk/bmrs/api/v1/balancing/pricing/market-index";

const responseSchema = z.object({
  data: z.array(
    z.object({
      startTime: z.iso.datetime(),
      price: z.number(),
      volume: z.number(),
    }),
  ),
});
export type MarketIndexRow = z.infer<typeof responseSchema>["data"][number];
export type Price = DataOf<typeof marketPriceUpdated>;

export async function fetchMarketIndex(from: Date, to: Date, signal?: AbortSignal): Promise<MarketIndexRow[]> {
  const url = new URL(MARKET_INDEX_URL);
  url.searchParams.set("from", from.toISOString());
  url.searchParams.set("to", to.toISOString());
  url.searchParams.set("format", "json");
  return responseSchema.parse(await getJson(url, signal)).data;
}

/**
 * One price per period, oldest first: the average across exchanges, weighted
 * by how much each traded. An exchange with no trades reports a price of 0,
 * which must not drag the average down; a period with no trades at all has
 * no price and is left out.
 */
export function toPrices(rows: MarketIndexRow[]): Price[] {
  const byPeriod = new Map<number, { value: number; volume: number }>();
  for (const row of rows) {
    if (row.volume <= 0) continue;
    const time = Date.parse(row.startTime);
    const period = byPeriod.get(time) ?? { value: 0, volume: 0 };
    period.value += row.price * row.volume;
    period.volume += row.volume;
    byPeriod.set(time, period);
  }
  return [...byPeriod]
    .sort(([a], [b]) => a - b)
    .map(([time, { value, volume }]) => ({
      periodStart: new Date(time).toISOString(),
      gbpPerMwh: Math.round((value / volume) * 100) / 100,
      volumeMwh: volume,
    }));
}
