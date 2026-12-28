import type { DataOf, EconomyFrequency, EconomyIndicator, economyIndicatorUpdated } from "@britain-power/events";
import { fetchOns, onsPoints, onsReleases, type OnsAnswer } from "@britain-power/ons";

/**
 * The two publishers of Britain's headline economic figures: the Office for
 * National Statistics (Open Government Licence) and the Bank of England.
 * Neither needs a key. This file is the only place that knows their
 * addresses, series codes and formats.
 */
const BANK = process.env.BANK_OF_ENGLAND_URL ?? "https://www.bankofengland.co.uk";
const REQUEST_TIMEOUT_MS = 45_000;
// The Bank's site turns away callers that don't say what they are.
const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; open-data-dashboard)" };

type Update = DataOf<typeof economyIndicatorUpdated>;
type Point = Update["points"][number];

async function get(url: string, signal?: AbortSignal): Promise<Response> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetch(url, { headers: HEADERS, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.ok) throw new Error(`${new URL(url).hostname} responded ${response.status}`);
  return response;
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const pad = (n: number) => String(n).padStart(2, "0");

// ---- Office for National Statistics ----

export interface OnsSeries {
  indicator: EconomyIndicator;
  frequency: Exclude<EconomyFrequency, "daily">;
  /** Where the series lives on the ONS site: its subject, four-letter code and dataset. */
  path: string;
}

export const ONS_SERIES: OnsSeries[] = [
  // Consumer Prices Index, change on a year earlier.
  { indicator: "inflation", frequency: "monthly", path: "/economy/inflationandpriceindices/timeseries/d7g7/mm23" },
  // Share of people aged 16 and over who want work and have none. Each figure is an average over three months.
  { indicator: "unemployment", frequency: "monthly", path: "/employmentandlabourmarket/peoplenotinwork/unemployment/timeseries/mgsx/lms" },
  // Share of people aged 16 to 64 in work, over the same three months.
  { indicator: "employment", frequency: "monthly", path: "/employmentandlabourmarket/peopleinwork/employmentandemployeetypes/timeseries/lf24/lms" },
  // Average weekly earnings, total pay, three-month average against a year earlier.
  { indicator: "wageGrowth", frequency: "monthly", path: "/employmentandlabourmarket/peopleinwork/earningsandworkinghours/timeseries/kac3/lms" },
  // Gross domestic product, change on the quarter before, after inflation.
  { indicator: "gdpGrowth", frequency: "quarterly", path: "/economy/grossdomesticproductgdp/timeseries/ihyq/qna" },
];

export const fetchOnsSeries = (series: OnsSeries, signal?: AbortSignal) => fetchOns(series.path, signal);

/** The series from `since` onwards, oldest first. Null when it holds no figures. */
export function toOnsUpdate(series: OnsSeries, answer: OnsAnswer, since: string): Update | null {
  const points = onsPoints(answer, series.frequency, since);
  if (points.length === 0) return null;
  return { indicator: series.indicator, frequency: series.frequency, ...onsReleases(answer), points };
}

// ---- Bank of England ----

/** The Bank's codes for its daily series. */
export const BANK_SERIES: Record<string, EconomyIndicator> = {
  // Official Bank Rate.
  IUDBEDR: "bankRate",
  // Spot exchange rates: US dollars and euros to one pound.
  XUDLUSS: "usdPerGbp",
  XUDLERS: "eurPerGbp",
  // What the government pays to borrow for ten years: the yield on its bonds ("gilts").
  IUDMNPY: "giltYield10y",
};

/** "2024-01-01" in the form the Bank's database takes: "01/Jan/2024". */
const bankDay = (day: string) => {
  const [year, month, date] = day.split("-");
  const name = MONTHS[Number(month) - 1]!;
  return `${date}/${name[0]}${name.slice(1).toLowerCase()}/${year}`;
};

/** Every daily series from `since` to today, as one table with a column for each. */
export const fetchBank = async (since: string, signal?: AbortSignal) =>
  (
    await get(
      `${BANK}/boeapps/database/_iadb-fromshowcolumns.asp?csv.x=yes&Datefrom=${bankDay(since)}&Dateto=now&SeriesCodes=${Object.keys(BANK_SERIES).join(",")}&CSVF=TN&UsingCodes=Y&VPD=Y&VFD=N`,
      signal,
    )
  ).text();

/** One update per series in the table. A day a series has no figure for, such as a bank holiday, is skipped. */
export function toBankUpdates(csv: string): Update[] {
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  const columns = (header ?? "").split(",").map((column) => column.trim());
  if (columns[0] !== "DATE") throw new Error(`the Bank's table starts "${(header ?? "").slice(0, 40)}", not with dates`);

  const pointsOf = new Map<EconomyIndicator, Point[]>();
  for (const row of rows) {
    const cells = row.split(",").map((cell) => cell.trim());
    const match = /^(\d{2}) ([A-Za-z]{3}) (\d{4})$/.exec(cells[0] ?? "");
    const month = match ? MONTHS.indexOf(match[2]!.toUpperCase()) : -1;
    if (!match || month < 0) continue;
    const period = `${match[3]}-${pad(month + 1)}-${match[1]}`;
    for (const [index, code] of columns.entries()) {
      const indicator = BANK_SERIES[code];
      const cell = cells[index];
      if (!indicator || !cell || !Number.isFinite(Number(cell))) continue;
      pointsOf.set(indicator, [...(pointsOf.get(indicator) ?? []), { period, value: Number(cell) }]);
    }
  }
  return [...pointsOf].map(([indicator, points]) => ({
    indicator,
    frequency: "daily" as const,
    releasedOn: null,
    nextReleaseOn: null,
    points: points.sort((a, b) => a.period.localeCompare(b.period)),
  }));
}

/**
 * A long series as several updates of at most `size` figures, oldest first.
 * Fifty years of daily figures is 13,000 points: too much for one event.
 */
export function inChunks(update: Update, size: number): Update[] {
  const chunks: Update[] = [];
  for (let start = 0; start < update.points.length; start += size) {
    chunks.push({ ...update, points: update.points.slice(start, start + size) });
  }
  return chunks;
}
