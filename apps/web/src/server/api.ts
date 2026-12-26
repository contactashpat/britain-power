import {
  frequencySchema,
  gasHistorySchema,
  gasLatestSchema,
  rainHistorySchema,
  waterLatestSchema,
  weatherLatestSchema,
  europeLatestSchema,
  parliamentLatestSchema,
  economyHistorySchema,
  type EconomyHistory,
  economyLatestSchema,
  type EconomyLatest,
  healthLatestSchema,
  type HealthLatest,
  type EuropeLatest,
  type ParliamentLatest,
  type WeatherLatest,
  type RainHistory,
  type WaterLatest,
  generationHistorySchema,
  latestGenerationSchema,
  latestMarketSchema,
  marketHistorySchema,
  outagesSchema,
  stationOutputSchema,
  statusSchema,
  type Frequency,
  type GasHistory,
  type GasLatest,
  type GenerationHistory,
  type LatestGeneration,
  type LatestMarket,
  type MarketHistory,
  type Outages,
  type StationOutput,
  type Status,
} from "@britain-power/api-contract";
import { createServerFn } from "@tanstack/react-start";
import type { z } from "zod";

const REQUEST_TIMEOUT_MS = 5_000;

export interface Dashboard {
  /** The web server's clock when this was assembled. Ages are measured from it. */
  asOf: string;
  /** When the figures below were last fetched successfully. */
  fetchedAt: string;
  /** False when the API could not be reached and these are the last figures we had. */
  live: boolean;
  /** Null while no reading has been recorded yet. */
  latest: LatestGeneration | null;
  market: LatestMarket;
  generationHistory: GenerationHistory;
  marketHistory: MarketHistory;
  stations: StationOutput;
  /** The last hour of grid frequency. */
  frequency: Frequency;
  outages: Outages;
  /** Null when the API cannot be asked. */
  status: Status | null;
}

async function get<S extends z.ZodType>(path: string, schema: S): Promise<z.infer<S>> {
  const apiUrl = process.env.API_URL ?? "http://localhost:4000";
  const response = await fetch(`${apiUrl}${path}`, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`API responded ${response.status} for ${path}`);
  return schema.parse(await response.json());
}

/** The last complete answer from the API, kept so the page survives an outage. */
let lastGood: Omit<Dashboard, "asOf" | "live" | "status"> | undefined;

/**
 * Everything the page shows, in one call. Runs on the web server, never in
 * the browser: only this server knows where the API service lives.
 *
 * If the API fails, the last good figures are returned marked as not live.
 * It only throws when there has never been a good answer to fall back on.
 */
export const getDashboard = createServerFn({ method: "GET" }).handler(async (): Promise<Dashboard> => {
  const asOf = new Date().toISOString();
  // Status comes from the API's memory, so it can succeed when the database is down.
  const status = get("/v1/status", statusSchema).catch(() => null);
  try {
    const [latest, market, generationHistory, marketHistory, stations, frequency, outages] = await Promise.all([
      get("/v1/generation/latest", latestGenerationSchema.nullable()),
      get("/v1/market/latest", latestMarketSchema),
      get("/v1/generation/history?hours=24", generationHistorySchema),
      get("/v1/market/history?hours=24", marketHistorySchema),
      get("/v1/generation/stations", stationOutputSchema),
      get("/v1/grid/frequency?minutes=60", frequencySchema),
      get("/v1/outages", outagesSchema),
    ]);
    lastGood = { fetchedAt: asOf, latest, market, generationHistory, marketHistory, stations, frequency, outages };
    return { ...lastGood, asOf, live: true, status: await status };
  } catch (error) {
    if (!lastGood) throw error;
    console.error(`Serving figures from ${lastGood.fetchedAt}: ${String(error)}`);
    return { ...lastGood, asOf, live: false, status: await status };
  }
});

export interface Overview {
  /** Null when there is no reading, or the API can't be reached. */
  generation: LatestGeneration | null;
  gas: GasLatest | null;
  /** Without the positions of rivers within their usual range: the front page has no map. */
  water: WaterLatest | null;
  europe: EuropeLatest | null;
  parliament: ParliamentLatest | null;
  /** Without the history: the front page draws no charts. */
  economy: EconomyLatest | null;
  health: HealthLatest | null;
  status: Status | null;
}

/** The headline figure for each system, for the front page. A system that can't be read is left out, never an error. */
export const getOverview = createServerFn({ method: "GET" }).handler(async (): Promise<Overview> => {
  const [generation, gas, water, europe, parliament, economy, health, status] = await Promise.all([
    get("/v1/generation/latest", latestGenerationSchema.nullable()).catch(() => null),
    get("/v1/gas/latest", gasLatestSchema).catch(() => null),
    get("/v1/water/latest", waterLatestSchema).catch(() => null),
    get("/v1/europe/latest", europeLatestSchema).catch(() => null),
    get("/v1/parliament/latest", parliamentLatestSchema).catch(() => null),
    get("/v1/economy/latest", economyLatestSchema).catch(() => null),
    get("/v1/health/latest", healthLatestSchema).catch(() => null),
    get("/v1/status", statusSchema).catch(() => null),
  ]);
  return { generation, gas, water: water && { ...water, rivers: { ...water.rivers, notable: [], normal: [] } }, europe,
    parliament,
    economy: economy && { indicators: economy.indicators.map((indicator) => ({ ...indicator, history: [] })) },
    health: health && { indicators: health.indicators.map((indicator) => ({ ...indicator, history: [] })) },
    status,
  };
});

export interface GasPage {
  asOf: string;
  gas: GasLatest;
  history: GasHistory;
  /** For the link to electricity: how much power gas is making. Null when not known. */
  generation: LatestGeneration | null;
  status: Status | null;
}

/** Everything the gas page shows. Throws when the gas figures themselves can't be read. */
export const getGas = createServerFn({ method: "GET" }).handler(async (): Promise<GasPage> => {
  const asOf = new Date().toISOString();
  const [gas, history, generation, status] = await Promise.all([
    get("/v1/gas/latest", gasLatestSchema),
    get("/v1/gas/history?hours=24", gasHistorySchema),
    get("/v1/generation/latest", latestGenerationSchema.nullable()).catch(() => null),
    get("/v1/status", statusSchema).catch(() => null),
  ]);
  return { asOf, gas, history, generation, status };
});

export interface WaterPage {
  asOf: string;
  water: WaterLatest;
  rain: RainHistory;
  /** Null when the weather can't be read; the rest of the page still stands. */
  weather: WeatherLatest | null;
  status: Status | null;
}

/** Everything the water page shows. Throws when the water figures themselves can't be read. */
export const getWater = createServerFn({ method: "GET" }).handler(async (): Promise<WaterPage> => {
  const asOf = new Date().toISOString();
  const [water, rain, weather, status] = await Promise.all([
    get("/v1/water/latest", waterLatestSchema),
    get("/v1/water/rain?hours=24", rainHistorySchema),
    get("/v1/weather/latest", weatherLatestSchema).catch(() => null),
    get("/v1/status", statusSchema).catch(() => null),
  ]);
  return { asOf, water, rain, weather, status };
});

export interface EuropePage {
  europe: EuropeLatest;
  /** Britain's own figures, to set beside its neighbours. Null when they can't be read. */
  generation: LatestGeneration | null;
  gbpPerMwh: number | null;
  status: Status | null;
}

/** Everything the Europe page shows. Throws when the European figures themselves can't be read. */
export const getEurope = createServerFn({ method: "GET" }).handler(async (): Promise<EuropePage> => {
  const [europe, generation, market, status] = await Promise.all([
    get("/v1/europe/latest", europeLatestSchema),
    get("/v1/generation/latest", latestGenerationSchema.nullable()).catch(() => null),
    get("/v1/market/latest", latestMarketSchema).catch(() => null),
    get("/v1/status", statusSchema).catch(() => null),
  ]);
  return { europe, generation, gbpPerMwh: market?.price?.gbpPerMwh ?? null, status };
});

export interface ParliamentPage {
  asOf: string;
  parliament: ParliamentLatest;
  status: Status | null;
}

/** Everything the Parliament page shows. Throws when it can't be read. */
export const getParliament = createServerFn({ method: "GET" }).handler(async (): Promise<ParliamentPage> => {
  const asOf = new Date().toISOString();
  const [parliament, status] = await Promise.all([
    get("/v1/parliament/latest", parliamentLatestSchema),
    get("/v1/status", statusSchema).catch(() => null),
  ]);
  return { asOf, parliament, status };
});

export interface EconomyPage {
  economy: EconomyLatest;
  status: Status | null;
}

/** Everything the economy page shows. Throws when it can't be read. */
export const getEconomy = createServerFn({ method: "GET" }).handler(async (): Promise<EconomyPage> => {
  const [economy, status] = await Promise.all([
    get("/v1/economy/latest", economyLatestSchema),
    get("/v1/status", statusSchema).catch(() => null),
  ]);
  return { economy, status };
});

/** The stretches of time the history page offers, in years. "all" is everything held. */
export const HISTORY_RANGES = { "1y": 1, "5y": 5, "15y": 15, all: null } as const;
export type HistoryRange = keyof typeof HISTORY_RANGES;
export const isHistoryRange = (value: unknown): value is HistoryRange => typeof value === "string" && value in HISTORY_RANGES;

export interface EconomyMeasurePage {
  /** The measure's newest figures, for the heading. */
  indicator: EconomyLatest["indicators"][number];
  history: EconomyHistory;
  range: HistoryRange;
}

/** One measure of the economy over a chosen stretch. Null when there is no such measure or it has no figures. */
export const getEconomyMeasure = createServerFn({ method: "GET" })
  .validator((input: { indicator: string; range: string }) => input)
  .handler(async ({ data }): Promise<EconomyMeasurePage | null> => {
    // The name goes into an address, so only one this site knows is passed on.
    const economy = await get("/v1/economy/latest", economyLatestSchema);
    const indicator = economy.indicators.find((each) => each.id === data.indicator);
    if (!indicator) return null;
    const range = isHistoryRange(data.range) ? data.range : "all";
    const years = HISTORY_RANGES[range];
    const from = years === null ? "" : `&from=${Number(indicator.latest.period.slice(0, 4)) - years}${indicator.latest.period.slice(4)}`;
    const history = await get(`/v1/economy/history?indicator=${indicator.id}${from}`, economyHistorySchema);
    return { indicator, history, range };
  });

export interface EconomyComparePage {
  /** The measures that have figures, with their histories over the chosen stretch. */
  series: EconomyHistory[];
  range: HistoryRange;
}

/** Several measures of the economy over the same stretch. Measures that can't be read are left out. */
export const getEconomyCompare = createServerFn({ method: "GET" })
  .validator((input: { measures: string[]; range: string }) => input)
  .handler(async ({ data }): Promise<EconomyComparePage> => {
    const range = isHistoryRange(data.range) ? data.range : "15y";
    const years = HISTORY_RANGES[range];
    const today = new Date().toISOString().slice(0, 10);
    const from = years === null ? "" : `&from=${Number(today.slice(0, 4)) - years}${today.slice(4, 8)}01`;
    // Names go into an address, so only letters are let through; the API checks them against its own list.
    const asked = [...new Set(data.measures)].filter((name) => /^[A-Za-z0-9]+$/.test(name)).slice(0, 12);
    const series = await Promise.all(
      asked.map((name) => get(`/v1/economy/history?indicator=${name}${from}`, economyHistorySchema).catch(() => null)),
    );
    return { series: series.filter((each) => each !== null), range };
  });

export interface HealthPage {
  health: HealthLatest;
  status: Status | null;
}

/** Everything the health page shows. Throws when it can't be read. */
export const getHealth = createServerFn({ method: "GET" }).handler(async (): Promise<HealthPage> => {
  const [health, status] = await Promise.all([
    get("/v1/health/latest", healthLatestSchema),
    get("/v1/status", statusSchema).catch(() => null),
  ]);
  return { health, status };
});
