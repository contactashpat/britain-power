import type { DataOf, marketHouseholdUpdated } from "@britain-power/events";
import { z } from "zod";
import { getJson } from "./http.ts";

/**
 * Octopus Energy's Agile tariff: a household price that changes every
 * half-hour and follows the wholesale market. Tomorrow's prices are
 * published each afternoon. The price differs by region; one is shown.
 */
const OCTOPUS_URL = process.env.OCTOPUS_URL ?? "https://api.octopus.energy/v1";
const PRODUCT = process.env.OCTOPUS_PRODUCT ?? "AGILE-24-10-01";
/** Octopus's letter for a distribution region. C is London. */
const REGION = process.env.OCTOPUS_REGION ?? "C";
/** More than two days of half-hours, so one page always holds everything asked for. */
const PAGE_SIZE = 1500;

const responseSchema = z.object({
  results: z.array(
    z.object({
      valid_from: z.iso.datetime(),
      value_inc_vat: z.number(),
    }),
  ),
});
export type OctopusRate = z.infer<typeof responseSchema>["results"][number];
export type HouseholdPrice = DataOf<typeof marketHouseholdUpdated>;

export async function fetchAgileRates(from: Date, signal?: AbortSignal): Promise<OctopusRate[]> {
  const tariff = `E-1R-${PRODUCT}-${REGION}`;
  const url = new URL(`${OCTOPUS_URL}/products/${PRODUCT}/electricity-tariffs/${tariff}/standard-unit-rates/`);
  url.searchParams.set("period_from", from.toISOString());
  url.searchParams.set("page_size", String(PAGE_SIZE));
  return responseSchema.parse(await getJson(url, signal)).results;
}

/** Oldest first; the feed gives newest first. */
export function toHouseholdPrices(rates: OctopusRate[]): HouseholdPrice[] {
  return rates
    .map((rate) => ({
      periodStart: new Date(rate.valid_from).toISOString(),
      pencePerKwh: rate.value_inc_vat,
    }))
    .sort((a, b) => Date.parse(a.periodStart) - Date.parse(b.periodStart));
}
