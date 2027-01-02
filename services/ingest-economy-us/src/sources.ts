import type { DataOf, EconomyFrequency, EconomyIndicator, economyIndicatorUpdated } from "@britain-power/events";
import { z } from "zod";

/**
 * The publishers of the United States' headline economic figures. None
 * needs a key. This file is the only place that knows their addresses,
 * series codes and formats.
 *
 *  - Bureau of Labor Statistics: unemployment, prices and pay
 *  - Federal Reserve Bank of New York: the Federal Reserve's interest rate
 *  - US Treasury: what the government pays to borrow
 *  - OECD: growth, from the Bureau of Economic Analysis' figures (the
 *    bureau's own service needs a key)
 */
const BLS = process.env.BLS_URL ?? "https://api.bls.gov";
const NEW_YORK_FED = process.env.NEW_YORK_FED_URL ?? "https://markets.newyorkfed.org";
const TREASURY = process.env.US_TREASURY_URL ?? "https://home.treasury.gov";
const OECD = process.env.OECD_URL ?? "https://sdmx.oecd.org";
const REQUEST_TIMEOUT_MS = 60_000;
const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; open-data-dashboard)" };

type Update = DataOf<typeof economyIndicatorUpdated>;
type Point = Update["points"][number];

/** `missing` is what to answer when the publisher says there is nothing at the address; without it that is an error like any other. */
async function get(url: string, init: RequestInit, signal?: AbortSignal): Promise<Response>;
async function get(url: string, init: RequestInit, signal: AbortSignal | undefined, missing: "null"): Promise<Response | null>;
async function get(url: string, init: RequestInit, signal?: AbortSignal, missing?: "null"): Promise<Response | null> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetch(url, { ...init, headers: { ...HEADERS, ...init.headers }, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (response.status === 404 && missing) return null;
  if (!response.ok) throw new Error(`${new URL(url).hostname} responded ${response.status}`);
  return response;
}

const pad = (n: number) => String(n).padStart(2, "0");
const oneDecimal = (value: number) => Math.round(value * 10) / 10;
const oldestFirst = (points: Point[]) => points.sort((a, b) => a.period.localeCompare(b.period));
const update = (indicator: EconomyIndicator, frequency: EconomyFrequency, points: Point[]): Update => ({
  country: "US",
  indicator,
  frequency,
  releasedOn: null,
  nextReleaseOn: null,
  points: oldestFirst(points),
});

// ---- Bureau of Labor Statistics ----

/** The bureau's codes for its monthly series. */
export const BLS_SERIES = {
  // Share of people aged 16 and over who want work and have none, seasonally adjusted.
  unemployment: "LNS14000000",
  // Consumer Price Index for all urban consumers, the level. Inflation is its change on a year earlier.
  prices: "CUUR0000SA0",
  // Average hourly earnings of all private employees, in dollars, from 2006.
  earnings: "CES0500000003",
} as const;

/** Without a key the bureau gives at most ten years in an answer, and takes 25 requests a day. */
export const BLS_MOST_YEARS = 10;

const blsSchema = z.object({
  status: z.string(),
  message: z.array(z.string()).default([]),
  Results: z
    .object({
      series: z.array(z.object({ seriesID: z.string(), data: z.array(z.object({ year: z.string(), period: z.string(), value: z.string() })) })),
    })
    .optional(),
});
export type BlsAnswer = z.infer<typeof blsSchema>;

/** Every series for a run of years, both ends included. */
export async function fetchBls(startYear: number, endYear: number, signal?: AbortSignal): Promise<BlsAnswer> {
  const response = await get(
    `${BLS}/publicAPI/v1/timeseries/data/`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ seriesid: Object.values(BLS_SERIES), startyear: String(startYear), endyear: String(endYear) }),
    },
    signal,
  );
  return blsSchema.parse(await response.json());
}

/** The runs of years, oldest first, that cover `from` to `to` in as few requests as the bureau allows. */
export function yearWindows(from: number, to: number): [number, number][] {
  const windows: [number, number][] = [];
  for (let end = to; end >= from; end -= BLS_MOST_YEARS) windows.unshift([Math.max(from, end - BLS_MOST_YEARS + 1), end]);
  return windows;
}

/** One series from several answers as monthly points, oldest first. A month the bureau has no figure for is written "-". */
function blsPoints(answers: BlsAnswer[], seriesId: string): Point[] {
  const points = new Map<string, number>();
  for (const answer of answers) {
    for (const each of answer.Results?.series.find((series) => series.seriesID === seriesId)?.data ?? []) {
      const month = /^M(0[1-9]|1[0-2])$/.exec(each.period);
      const value = Number(each.value);
      if (month && each.value.trim() !== "" && Number.isFinite(value)) points.set(`${each.year}-${month[1]}-01`, value);
    }
  }
  return oldestFirst([...points].map(([period, value]) => ({ period, value })));
}

/** The change, in percent, on the same month a year earlier. A month is left out when that earlier month has no figure. */
export function yearOnYear(points: Point[]): Point[] {
  const byPeriod = new Map(points.map((point) => [point.period, point.value]));
  return points.flatMap((point) => {
    const before = byPeriod.get(`${Number(point.period.slice(0, 4)) - 1}${point.period.slice(4)}`);
    return before ? [{ period: point.period, value: oneDecimal((point.value / before - 1) * 100) }] : [];
  });
}

/** Unemployment, inflation and pay growth from the bureau's answers. A measure with no figures is left out. */
export function toBlsUpdates(answers: BlsAnswer[]): Update[] {
  const failed = answers.find((answer) => answer.status !== "REQUEST_SUCCEEDED");
  if (failed) throw new Error(`the Bureau of Labor Statistics said ${failed.status}: ${failed.message.join(" ").slice(0, 200)}`);
  return [
    update("unemployment", "monthly", blsPoints(answers, BLS_SERIES.unemployment)),
    update("inflation", "monthly", yearOnYear(blsPoints(answers, BLS_SERIES.prices))),
    update("wageGrowth", "monthly", yearOnYear(blsPoints(answers, BLS_SERIES.earnings))),
  ].filter((each) => each.points.length > 0);
}

// ---- Federal Reserve Bank of New York ----

const fedSchema = z.object({
  refRates: z.array(z.object({ effectiveDate: z.iso.date(), targetRateFrom: z.number().optional(), targetRateTo: z.number().optional() })),
});
export type FedAnswer = z.infer<typeof fedSchema>;

/** The federal funds rate and the Federal Reserve's target for it, each working day from `since`. Figures start in July 2000. */
export const fetchFed = async (since: string, signal?: AbortSignal): Promise<FedAnswer> =>
  fedSchema.parse(
    await (
      await get(`${NEW_YORK_FED}/api/rates/unsecured/effr/search.json?startDate=${since}&endDate=${new Date().toISOString().slice(0, 10)}`, {}, signal)
    ).json(),
  );

/**
 * The Federal Reserve's rate, day by day. Since 2008 it has set a range a
 * quarter of a point wide, and the top of the range is the figure usually
 * quoted; before that it set a single number.
 */
export function toFedUpdate(answer: FedAnswer): Update | null {
  const points = answer.refRates.flatMap((day) => {
    const value = day.targetRateTo ?? day.targetRateFrom;
    return value === undefined ? [] : [{ period: day.effectiveDate, value }];
  });
  return points.length > 0 ? update("bankRate", "daily", points) : null;
}

// ---- US Treasury ----

/**
 * The yields on government bonds for every working day of one year, as a
 * table. Figures start in 1990. Null when the Treasury has no table for the
 * year, which is how it answers for a new year until its first working day.
 */
export const fetchTreasury = async (year: number, signal?: AbortSignal): Promise<string | null> =>
  (
    await get(
      `${TREASURY}/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${year}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${year}&page&_format=csv`,
      {},
      signal,
      "null",
    )
  )?.text() ?? null;

/**
 * Whether a year is young enough on `today` ("2027-01-02") to have no table
 * yet. The first working day can be as late as the 4th, and the table follows
 * a day behind; after the first fortnight a missing table is a fault.
 */
export const mayHaveNoTable = (year: number, today: string) => today.slice(0, 4) === String(year) && today.slice(5) < "01-15";

/** What the government paid to borrow for ten years on each day in the tables. A day with no figure is skipped. */
export function toTreasuryUpdate(tables: string[]): Update | null {
  const points: Point[] = [];
  for (const table of tables) {
    const [header, ...rows] = table.trim().split(/\r?\n/);
    const columns = (header ?? "").split(",").map((column) => column.replaceAll('"', "").trim());
    const tenYears = columns.indexOf("10 Yr");
    if (columns[0] !== "Date" || tenYears < 0) throw new Error(`the Treasury's table starts "${(header ?? "").slice(0, 40)}", not with dates and a ten-year column`);
    for (const row of rows) {
      const cells = row.split(",");
      const day = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(cells[0]?.trim() ?? "");
      const value = Number(cells[tenYears]);
      if (day && cells[tenYears]?.trim() && Number.isFinite(value)) points.push({ period: `${day[3]}-${day[1]}-${day[2]}`, value });
    }
  }
  return points.length > 0 ? update("giltYield10y", "daily", points) : null;
}

// ---- OECD ----

/** Gross domestic product, change on the quarter before, after inflation and seasonally adjusted, as a table from `sinceYear`. */
export const fetchGrowth = async (sinceYear: number, signal?: AbortSignal) =>
  (
    await get(
      `${OECD}/public/rest/data/OECD.SDD.NAD,DSD_NAMAIN1@DF_QNA_EXPENDITURE_GROWTH_OECD,/Q..USA.S1..B1GQ......G1.?startPeriod=${sinceYear}-Q1&dimensionAtObservation=AllDimensions`,
      { headers: { accept: "application/vnd.sdmx.data+csv; charset=utf-8" } },
      signal,
    )
  ).text();

/**
 * Growth by quarter. This is the change on the quarter before, as Britain
 * reports it; American headlines usually quote the same change as a yearly
 * pace, which is about four times as large.
 */
export function toGrowthUpdate(table: string): Update | null {
  const [header, ...rows] = table.trim().split(/\r?\n/);
  const columns = (header ?? "").split(",");
  const [quarter, value] = [columns.indexOf("TIME_PERIOD"), columns.indexOf("OBS_VALUE")];
  if (quarter < 0 || value < 0) throw new Error(`the OECD's table starts "${(header ?? "").slice(0, 40)}", without periods and values`);
  const points = rows.flatMap((row) => {
    const cells = row.split(",");
    const match = /^(\d{4})-Q([1-4])$/.exec(cells[quarter] ?? "");
    const figure = Number(cells[value]);
    return match && cells[value] !== "" && Number.isFinite(figure) ? [{ period: `${match[1]}-${pad((Number(match[2]) - 1) * 3 + 1)}-01`, value: oneDecimal(figure) }] : [];
  });
  return points.length > 0 ? update("gdpGrowth", "quarterly", points) : null;
}
