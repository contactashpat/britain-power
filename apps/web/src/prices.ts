import type { MarketHistory } from "@britain-power/api-contract";
import type { Series } from "./charts/TimeChart";

/** A wholesale price in pounds per MWh is a tenth of that in pence per kWh. */
export const toPencePerKwh = (gbpPerMwh: number) => gbpPerMwh / 10;

/**
 * Wholesale and household prices on one scale, pence per kWh, for one chart.
 * The two feeds do not always cover the same half-hours, so only periods
 * both have are drawn. With no household prices at all, wholesale is shown alone.
 */
export function priceHistory(market: MarketHistory): { times: number[]; series: Series[] } {
  const wholesale: Series = { key: "wholesale", label: "Wholesale", color: "#338ced", values: [] };
  if (market.household.length === 0) {
    wholesale.values = market.prices.map((p) => toPencePerKwh(p.gbpPerMwh));
    return { times: market.prices.map((p) => Date.parse(p.periodStart)), series: [wholesale] };
  }

  const household: Series = { key: "household", label: "Household", color: "#e76624", values: [] };
  const householdAt = new Map(market.household.map((h) => [Date.parse(h.periodStart), h.pencePerKwh]));
  const times: number[] = [];
  for (const price of market.prices) {
    const time = Date.parse(price.periodStart);
    const pence = householdAt.get(time);
    if (pence === undefined) continue;
    times.push(time);
    wholesale.values.push(toPencePerKwh(price.gbpPerMwh));
    household.values.push(pence);
  }
  return { times, series: [wholesale, household] };
}
