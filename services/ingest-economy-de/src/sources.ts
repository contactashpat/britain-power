import type { DataOf, EconomyFrequency, EconomyIndicator, economyIndicatorUpdated } from "@britain-power/events";
import { z } from "zod";

/**
 * The publishers of Germany's headline economic figures. None needs a key.
 * This file is the only place that knows their addresses, series codes and
 * formats.
 *
 *  - Eurostat: unemployment, prices, growth and pay, measured the same way
 *    in every EU country, so another country is a change of one code
 *  - European Central Bank: the interest rate it sets for the euro area
 *  - Deutsche Bundesbank: what the German government pays to borrow
 */
const EUROSTAT = process.env.EUROSTAT_URL ?? "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data";
const ECB = process.env.ECB_URL ?? "https://data-api.ecb.europa.eu";
const BUNDESBANK = process.env.BUNDESBANK_URL ?? "https://api.statistiken.bundesbank.de";
const REQUEST_TIMEOUT_MS = 60_000;
const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; open-data-dashboard)" };

type Update = DataOf<typeof economyIndicatorUpdated>;
type Point = Update["points"][number];

async function get(url: string, signal?: AbortSignal): Promise<Response> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetch(url, { headers: HEADERS, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.ok) throw new Error(`${new URL(url).hostname} responded ${response.status}`);
  return response;
}

const isDay = (text: string) => /^\d{4}-\d{2}-\d{2}$/.test(text);

function update(indicator: EconomyIndicator, frequency: EconomyFrequency, points: Point[], releasedOn: string | null = null): Update | null {
  if (points.length === 0) return null;
  return { country: "DE", indicator, frequency, releasedOn, nextReleaseOn: null, points: points.sort((a, b) => a.period.localeCompare(b.period)) };
}

// ---- Eurostat ----

export interface EurostatSeries {
  indicator: EconomyIndicator;
  frequency: "monthly" | "quarterly";
  dataset: string;
  /** One value for every dimension but time, so the answer is a single series. */
  filters: Record<string, string>;
}

const GERMANY = "DE";

export const EUROSTAT_SERIES: EurostatSeries[] = [
  // Share of the workforce without work, by the international definition, seasonally adjusted. From 1991.
  { indicator: "unemployment", frequency: "monthly", dataset: "une_rt_m", filters: { geo: GERMANY, s_adj: "SA", age: "TOTAL", sex: "T", unit: "PC_ACT" } },
  // The harmonised index of consumer prices, all items, against a year earlier.
  { indicator: "inflation", frequency: "monthly", dataset: "prc_hicp_minr", filters: { geo: GERMANY, unit: "RCH_A", coicop18: "TOTAL" } },
  // What the economy produced, against the quarter before, adjusted for prices, seasons and working days. From 1991.
  { indicator: "gdpGrowth", frequency: "quarterly", dataset: "namq_10_gdp", filters: { geo: GERMANY, unit: "CLV_PCH_PRE", s_adj: "SCA", na_item: "B1GQ" } },
  // Wages and salaries per hour worked in businesses, against the same quarter a year earlier. From 1997.
  { indicator: "wageGrowth", frequency: "quarterly", dataset: "lc_lci_r2_q", filters: { geo: GERMANY, unit: "PCH_SM", s_adj: "SCA", nace_r2: "B-S", lcstruct: "D11" } },
];

/** Eurostat's format: values keyed by their position in a grid whose shape is given by `size`. */
const eurostatSchema = z.object({
  updated: z.string().optional(),
  id: z.array(z.string()),
  size: z.array(z.number().int()),
  value: z.record(z.string(), z.number().nullable()),
  dimension: z.object({ time: z.object({ category: z.object({ index: z.record(z.string(), z.number().int()) }) }) }),
});
export type EurostatAnswer = z.infer<typeof eurostatSchema>;

export async function fetchEurostat(series: EurostatSeries, signal?: AbortSignal): Promise<EurostatAnswer> {
  const query = new URLSearchParams({ format: "JSON", lang: "EN", ...series.filters });
  return eurostatSchema.parse(await (await get(`${EUROSTAT}/${series.dataset}?${query}`, signal)).json());
}

/** "2026-10" or "2026-Q3" as the first day of that month or quarter. Null for anything else. */
export function periodStart(time: string): string | null {
  const month = /^(\d{4})-(\d{2})$/.exec(time);
  if (month) return `${month[1]}-${month[2]}-01`;
  const quarter = /^(\d{4})-Q([1-4])$/.exec(time);
  return quarter ? `${quarter[1]}-${String(Number(quarter[2]) * 3 - 2).padStart(2, "0")}-01` : null;
}

/** Null when the answer holds no figures. Throws when it is not a single series, so a wrong filter can't mix two. */
export function toEurostatUpdate(series: EurostatSeries, answer: EurostatAnswer): Update | null {
  const others = answer.size.filter((_, index) => answer.id[index] !== "time");
  if (answer.id.at(-1) !== "time" || others.some((size) => size !== 1)) throw new Error(`${series.dataset} answered with more than one series`);
  const points: Point[] = [];
  for (const [time, position] of Object.entries(answer.dimension.time.category.index)) {
    const [period, value] = [periodStart(time), answer.value[String(position)]];
    if (period && typeof value === "number") points.push({ period, value });
  }
  return update(series.indicator, series.frequency, points, answer.updated && isDay(answer.updated.slice(0, 10)) ? answer.updated.slice(0, 10) : null);
}

// ---- European Central Bank ----

/**
 * The deposit facility rate: what banks earn on money left overnight with
 * the central bank, and the rate that steers the euro area's interest rates
 * today. Given for every day since the euro began in 1999.
 */
export const fetchEcb = async (signal?: AbortSignal) =>
  (await get(`${ECB}/service/data/FM/D.U2.EUR.4F.KR.DFR.LEV?format=csvdata&detail=dataonly`, signal)).text();

export function toEcbUpdate(table: string, today: string): Update | null {
  const [header, ...rows] = table.trim().split(/\r?\n/);
  const columns = header?.split(",") ?? [];
  const [day, value] = [columns.indexOf("TIME_PERIOD"), columns.indexOf("OBS_VALUE")];
  if (day < 0 || value < 0) throw new Error("the central bank's table has no date or value column");
  const points = rows.flatMap((row) => {
    const cells = row.split(",");
    const [period, rate] = [cells[day] ?? "", Number(cells[value])];
    // The table can run a few days ahead, since a rate holds until it is changed.
    return isDay(period) && period <= today && cells[value] !== "" && Number.isFinite(rate) ? [{ period, value: rate }] : [];
  });
  return update("bankRate", "daily", points);
}

// ---- Deutsche Bundesbank ----

/** The yield on German government bonds with ten years left to run, each working day from 1997. */
export const fetchBundesbank = async (signal?: AbortSignal) =>
  (await get(`${BUNDESBANK}/rest/data/BBSIS/D.I.ZAR.ZI.EUR.S1311.B.A604.R10XX.R.A.A._Z._Z.A?format=csv&lang=en`, signal)).text();

/** The table opens with lines about the series; days with no trading carry a full stop for a value. */
export function toBundesbankUpdate(table: string): Update | null {
  const points = table.split(/\r?\n/).flatMap((row) => {
    const [period = "", figure = ""] = row.split(",");
    return isDay(period) && /^-?\d+(\.\d+)?$/.test(figure) ? [{ period, value: Number(figure) }] : [];
  });
  return update("giltYield10y", "daily", points);
}
