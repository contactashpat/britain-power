import {
  EUROPE_SOURCES,
  type DataOf,
  type EuropeSource,
  type europeFlowsUpdated,
  type europeGenerationUpdated,
} from "@britain-power/events";
import { z } from "zod";

/**
 * Energy-Charts, from the Fraunhofer Institute for Solar Energy Systems
 * (CC BY 4.0): Europe's grid operators' figures, gathered in one place. No
 * key, but it refuses callers who ask too quickly, so requests are spaced
 * out by the caller. This file is the only place that knows its field names.
 */
const API = process.env.ENERGY_CHARTS_URL ?? "https://api.energy-charts.info";
const REQUEST_TIMEOUT_MS = 45_000;

type Generation = Omit<DataOf<typeof europeGenerationUpdated>, "country">;

async function getJson<S extends z.ZodType>(path: string, schema: S, signal?: AbortSignal): Promise<z.infer<S>> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetch(`${API}${path}`, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.ok) throw new Error(`Energy-Charts responded ${response.status} for ${path}`);
  return schema.parse(await response.json());
}

// ---- Generation ----

const publicPowerSchema = z.object({
  unix_seconds: z.array(z.number()),
  production_types: z.array(z.object({ name: z.string(), data: z.array(z.number().nullable()) })),
});
export type PublicPower = z.infer<typeof publicPowerSchema>;

/** Today so far, in megawatts, usually every 15 minutes and an hour or three behind. */
export const fetchPublicPower = (country: string, signal?: AbortSignal) =>
  getJson(`/public_power?country=${country.toLowerCase()}`, publicPowerSchema, signal);

/** Which of our kinds each of their series belongs to. A series not listed here is not generation. */
const SOURCE_OF: Record<string, EuropeSource> = {
  Nuclear: "nuclear",
  "Wind offshore": "wind",
  "Wind onshore": "wind",
  Solar: "solar",
  "Hydro Run-of-River": "hydro",
  "Hydro water reservoir": "hydro",
  "Hydro pumped storage": "hydro",
  Biomass: "biomass",
  Geothermal: "biomass",
  "Other renewables": "biomass",
  "Fossil gas": "gas",
  "Fossil coal-derived gas": "gas",
  "Fossil brown coal / lignite": "coal",
  "Fossil hard coal": "coal",
  "Fossil oil": "oil",
  "Fossil oil shale": "oil",
  "Fossil peat": "coal",
  Others: "other",
  Waste: "other",
  Battery: "other",
};
const TRADE = "Cross border electricity trading";

/** A series may lag the rest and be carried forward if it made no more than this share of the last complete total. */
const MAY_LAG_SHARE = 0.03;

/**
 * The newest moment the generation series can vouch for. The last slots of
 * a day are often only partly filled in, and a half-reported moment would
 * make a country look as if its power stations had switched off. So: find
 * the newest moment every series has, then move forward from it for as long
 * as the only series missing are small ones, carrying their last figure.
 * Null when no moment is complete.
 */
export function toGeneration(power: PublicPower): Generation | null {
  const series = power.production_types.filter(
    (each) => each.name in SOURCE_OF && each.data.some((value) => value !== null),
  );
  if (series.length === 0) return null;
  let complete = power.unix_seconds.length - 1;
  while (complete >= 0 && !series.every((each) => each.data[complete] != null)) complete--;
  if (complete < 0) return null;

  const at = (each: (typeof series)[number], index: number) => Math.max(each.data[index]!, 0);
  const total = series.reduce((sum, each) => sum + at(each, complete), 0);
  let index = complete;
  for (let next = complete + 1; next < power.unix_seconds.length; next++) {
    const missing = series.filter((each) => each.data[next] == null);
    const missingShare = total > 0 ? missing.reduce((sum, each) => sum + at(each, complete), 0) / total : 1;
    if (missing.length === series.length || missingShare > MAY_LAG_SHARE) break;
    index = next;
  }

  const sources = Object.fromEntries(EUROPE_SOURCES.map((source) => [source, 0])) as Record<EuropeSource, number>;
  // A meter can read a little below zero when a station is idle.
  for (const each of series) sources[SOURCE_OF[each.name]!] += at(each, each.data[index] == null ? complete : index);
  const trade = power.production_types.find((each) => each.name === TRADE);
  return {
    measuredAt: new Date(power.unix_seconds[index]! * 1000).toISOString(),
    sources,
    netImportMw: trade?.data[index] ?? trade?.data[complete] ?? null,
  };
}

// ---- Price ----

const priceSchema = z.object({
  unix_seconds: z.array(z.number()),
  price: z.array(z.number().nullable()),
  unit: z.string(),
});
export type Prices = z.infer<typeof priceSchema>;

/** Today's day-ahead prices for a market zone, each for the period starting at its time. */
export const fetchPrices = (zone: string, signal?: AbortSignal) => getJson(`/price?bzn=${encodeURIComponent(zone)}`, priceSchema, signal);

/** The price for the period `now` falls in. Null when the day's prices don't reach it. */
export function toPrice(prices: Prices, now: number): { periodStart: string; eurPerMwh: number } | null {
  if (!prices.unit.replace(/\s/g, "").toUpperCase().startsWith("EUR/MWH")) throw new Error(`prices are in ${prices.unit}, not euros a megawatt-hour`);
  const step = prices.unix_seconds.length > 1 ? prices.unix_seconds[1]! - prices.unix_seconds[0]! : 3600;
  for (let index = prices.unix_seconds.length - 1; index >= 0; index--) {
    const start = prices.unix_seconds[index]! * 1000;
    const price = prices.price[index];
    if (start <= now && now < start + step * 1000 && price != null) {
      return { periodStart: new Date(start).toISOString(), eurPerMwh: price };
    }
  }
  return null;
}

// ---- Flows across borders ----

const crossBorderSchema = z.object({
  unix_seconds: z.array(z.number()),
  countries: z.array(z.object({ name: z.string(), data: z.array(z.number().nullable()) })),
});
export type CrossBorder = z.infer<typeof crossBorderSchema>;

/** Today so far: the electricity physically crossing each of a country's borders, in gigawatts, positive coming in. */
export const fetchCrossBorder = (country: string, signal?: AbortSignal) =>
  getJson(`/cbpf?country=${country.toLowerCase()}`, crossBorderSchema, signal);

/** Their names for the neighbours. A series not listed here (their own "sum" among them) is left out. */
const CODE_OF: Record<string, string> = {
  Austria: "AT",
  Belgium: "BE",
  "Czech Republic": "CZ",
  Czechia: "CZ",
  Denmark: "DK",
  Estonia: "EE",
  Finland: "FI",
  France: "FR",
  Germany: "DE",
  Ireland: "IE",
  Italy: "IT",
  Lithuania: "LT",
  Luxembourg: "LU",
  Morocco: "MA",
  Netherlands: "NL",
  Norway: "NO",
  Poland: "PL",
  Portugal: "PT",
  Slovakia: "SK",
  Slovenia: "SI",
  Spain: "ES",
  Sweden: "SE",
  Switzerland: "CH",
  Ukraine: "UA",
  "United Kingdom": "GB",
  "Great Britain": "GB",
};

/** How far back from the newest slot to look for a border's last real figure. */
const FLOW_WINDOW_SECONDS = 3 * 3600;

type Flow = DataOf<typeof europeFlowsUpdated>["flows"][number];

/**
 * The newest trustworthy figure for each border. Two things in the source
 * get in the way. The newest slot is still being filled in, with some
 * operators' meters and not others, so it is never used. And a border that
 * has not reported yet is written as zero rather than left blank, so the
 * newest figure that isn't zero is taken; a border showing nothing but
 * zeros for three hours is taken to be carrying nothing.
 */
export function toFlows(crossBorder: CrossBorder): Flow[] {
  const last = crossBorder.unix_seconds.length - 2;
  if (last < 0) return [];
  const earliest = crossBorder.unix_seconds[last]! - FLOW_WINDOW_SECONDS;
  const at = (index: number) => new Date(crossBorder.unix_seconds[index]! * 1000).toISOString();

  const flows: Flow[] = [];
  for (const series of crossBorder.countries) {
    const neighbour = CODE_OF[series.name];
    if (!neighbour) continue;
    let quiet: number | null = null;
    let found: Flow | null = null;
    for (let index = last; index >= 0 && crossBorder.unix_seconds[index]! >= earliest; index--) {
      const gw = series.data[index];
      if (gw == null) continue;
      if (gw !== 0) {
        found = { neighbour, measuredAt: at(index), importMw: Math.round(gw * 1000) };
        break;
      }
      quiet ??= index;
    }
    if (found) flows.push(found);
    else if (quiet !== null) flows.push({ neighbour, measuredAt: at(quiet), importMw: 0 });
  }
  return flows;
}
