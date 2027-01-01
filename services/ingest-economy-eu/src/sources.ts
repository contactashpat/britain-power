import type { DataOf, EconomyFrequency, EconomyIndicator, economyIndicatorUpdated } from "@britain-power/events";
import { z } from "zod";

/**
 * The publishers of the headline economic figures of European countries.
 * None needs a key. This file is the only place that knows their addresses,
 * series codes and formats.
 *
 *  - Eurostat: unemployment, prices, growth and pay, measured the same way
 *    in every country it covers, so another country is one more code in the list
 *  - European Central Bank: the interest rate it sets for every euro country
 *  - Sveriges Riksbank, Norges Bank and Danmarks Nationalbank: the rates Sweden, Norway and Denmark set for themselves
 *  - Deutsche Bundesbank and Norges Bank: what their governments pay to borrow, daily
 *  - Eurostat again: what other governments pay to borrow, monthly
 */

/** The countries read, by the two-letter codes the site and Eurostat share. */
export const EUROPEAN_COUNTRIES = ["DE", "FR", "IT", "ES", "NL", "SE", "DK", "NO"] as const;
export type EuropeanCountry = (typeof EUROPEAN_COUNTRIES)[number];

/** The ones that use the euro, and so share the European Central Bank's rate. */
export const EURO_COUNTRIES = ["DE", "FR", "IT", "ES", "NL"] as const satisfies readonly EuropeanCountry[];

const EUROSTAT = process.env.EUROSTAT_URL ?? "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data";
const ECB = process.env.ECB_URL ?? "https://data-api.ecb.europa.eu";
const BUNDESBANK = process.env.BUNDESBANK_URL ?? "https://api.statistiken.bundesbank.de";
const RIKSBANK = process.env.RIKSBANK_URL ?? "https://api.riksbank.se";
const NORGES_BANK = process.env.NORGES_BANK_URL ?? "https://data.norges-bank.no";
const NATIONALBANKEN = process.env.NATIONALBANKEN_URL ?? "https://www.nationalbanken.dk";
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

function update(country: EuropeanCountry, indicator: EconomyIndicator, frequency: EconomyFrequency, points: Point[], releasedOn: string | null = null): Update | null {
  if (points.length === 0) return null;
  return { country, indicator, frequency, releasedOn, nextReleaseOn: null, points: points.sort((a, b) => a.period.localeCompare(b.period)) };
}

// ---- Eurostat ----

export interface EurostatSeries {
  country: EuropeanCountry;
  indicator: EconomyIndicator;
  frequency: "monthly" | "quarterly";
  dataset: string;
  /** One value for every dimension but time, so the answer is a single series. */
  filters: Record<string, string>;
}

/**
 * Countries with no daily bond yield to read: Eurostat's monthly average stands in.
 * Germany's and Norway's come daily from their central banks; Eurostat has none for Norway.
 */
const MONTHLY_YIELD: readonly EuropeanCountry[] = ["FR", "IT", "ES", "NL", "SE", "DK"];

/** The series Eurostat is asked for, for one country. */
export function eurostatSeries(country: EuropeanCountry): EurostatSeries[] {
  const geo = country;
  return [
    // Share of the workforce without work, by the international definition, seasonally adjusted.
    { country, indicator: "unemployment", frequency: "monthly", dataset: "une_rt_m", filters: { geo, s_adj: "SA", age: "TOTAL", sex: "T", unit: "PC_ACT" } },
    // The harmonised index of consumer prices, all items, against a year earlier.
    { country, indicator: "inflation", frequency: "monthly", dataset: "prc_hicp_minr", filters: { geo, unit: "RCH_A", coicop18: "TOTAL" } },
    // What the economy produced, against the quarter before, adjusted for prices, seasons and working days.
    { country, indicator: "gdpGrowth", frequency: "quarterly", dataset: "namq_10_gdp", filters: { geo, unit: "CLV_PCH_PRE", s_adj: "SCA", na_item: "B1GQ" } },
    // Wages and salaries per hour worked in businesses, against the same quarter a year earlier.
    { country, indicator: "wageGrowth", frequency: "quarterly", dataset: "lc_lci_r2_q", filters: { geo, unit: "PCH_SM", s_adj: "SCA", nace_r2: "B-S", lcstruct: "D11" } },
    // The yield on government bonds with about ten years to run, averaged over the month.
    ...(MONTHLY_YIELD.includes(country)
      ? [{ country, indicator: "giltYield10y", frequency: "monthly", dataset: "irt_lt_mcby_m", filters: { geo, int_rt: "MCBY" } } satisfies EurostatSeries]
      : []),
  ];
}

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
  return update(series.country, series.indicator, series.frequency, points, answer.updated && isDay(answer.updated.slice(0, 10)) ? answer.updated.slice(0, 10) : null);
}

// ---- European Central Bank ----

/**
 * The deposit facility rate: what banks earn on money left overnight with
 * the central bank, and the rate that steers the euro area's interest rates
 * today. Given for every day since the euro began in 1999.
 */
export const fetchEcb = async (signal?: AbortSignal) =>
  (await get(`${ECB}/service/data/FM/D.U2.EUR.4F.KR.DFR.LEV?format=csvdata&detail=dataonly`, signal)).text();

/** The same rate holds in every euro country, so each gets it as its own. */
export function toEcbUpdate(table: string, today: string, country: (typeof EURO_COUNTRIES)[number]): Update | null {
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
  return update(country, "bankRate", "daily", points);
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
  return update("DE", "giltYield10y", "daily", points);
}

// ---- Sveriges Riksbank ----

/** Sweden's policy rate for each working day since 1994. */
const riksbankSchema = z.array(z.object({ date: z.string(), value: z.number() }));
export type RiksbankAnswer = z.infer<typeof riksbankSchema>;

export const fetchRiksbank = async (signal?: AbortSignal) =>
  riksbankSchema.parse(await (await get(`${RIKSBANK}/swea/v1/Observations/SECBREPOEFF/1994-06-01`, signal)).json());

export const toRiksbankUpdate = (answer: RiksbankAnswer): Update | null =>
  update("SE", "bankRate", "daily", answer.flatMap(({ date, value }) => (isDay(date) ? [{ period: date, value }] : [])));

// ---- Norges Bank ----

/** Norway's policy rate, each working day from 1991. */
export const fetchNorgesBankRate = async (signal?: AbortSignal) =>
  (await get(`${NORGES_BANK}/api/data/IR/B.KPRA.SD.R?format=csv&locale=en`, signal)).text();

/** The yield on Norwegian government bonds with ten years left to run, each working day from 2019. */
export const fetchNorgesBankYield = async (signal?: AbortSignal) =>
  (await get(`${NORGES_BANK}/api/data/GOVT_GENERIC_RATES/B.10Y.GBON?format=csv&locale=en`, signal)).text();

/** Norges Bank's tables separate their columns with semicolons and name the two that matter. */
export function toNorgesBankUpdate(table: string, indicator: "bankRate" | "giltYield10y"): Update | null {
  const [header, ...rows] = table.trim().split(/\r?\n/);
  const columns = header?.split(";") ?? [];
  const [day, value] = [columns.indexOf("TIME_PERIOD"), columns.indexOf("OBS_VALUE")];
  if (day < 0 || value < 0) throw new Error("Norges Bank's table has no date or value column");
  const points = rows.flatMap((row) => {
    const cells = row.split(";");
    const [period, figure] = [cells[day] ?? "", cells[value] ?? ""];
    return isDay(period) && /^-?\d+(\.\d+)?$/.test(figure) ? [{ period, value: Number(figure) }] : [];
  });
  return update("NO", indicator, "daily", points);
}

// ---- Danmarks Nationalbank ----

const nationalbankenSchema = z.object({
  rates: z.array(z.object({ rateCode: z.object({ code: z.string() }), date: z.string(), rate: z.number() })),
});
export type NationalbankenAnswer = z.infer<typeof nationalbankenSchema>;

/** The bank's four rates, each as the days it was changed. */
export const fetchNationalbanken = async (signal?: AbortSignal) =>
  nationalbankenSchema.parse(await (await get(`${NATIONALBANKEN}/api/interestrates?format=json&lang=en&startDate=1992-04-01`, signal)).json());

const DAY_MS = 86_400_000;

/**
 * The certificates of deposit rate: what banks earn on money placed with the
 * central bank, and the rate it moves to hold the krone steady against the
 * euro. The bank gives only the days the rate changed, so every day up to
 * `today` is filled in with the rate then in force, as the other central
 * banks' tables are.
 */
export function toNationalbankenUpdate(answer: NationalbankenAnswer, today: string): Update | null {
  const changes = answer.rates
    .flatMap(({ rateCode, date, rate }) => (rateCode.code === "IND" && isDay(date.slice(0, 10)) ? [{ period: date.slice(0, 10), value: rate }] : []))
    .filter((change) => change.period <= today)
    .sort((a, b) => a.period.localeCompare(b.period));
  const points: Point[] = [];
  changes.forEach((change, index) => {
    const until = changes[index + 1]?.period ?? new Date(Date.parse(today) + DAY_MS).toISOString().slice(0, 10);
    for (let day = Date.parse(change.period); day < Date.parse(until); day += DAY_MS) {
      points.push({ period: new Date(day).toISOString().slice(0, 10), value: change.value });
    }
  });
  return update("DK", "bankRate", "daily", points);
}
