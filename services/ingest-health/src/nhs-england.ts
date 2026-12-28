import type { DataOf, HealthIndicator, healthIndicatorUpdated } from "@britain-power/events";
import { excelDay, type SheetRow } from "./xlsx.ts";

/**
 * NHS England's monthly statistics (Open Government Licence, no key). There
 * is no API: each month a new spreadsheet or CSV file goes up under a new
 * name, linked from a page per subject. So reading means opening the page,
 * finding the link, then reading the file. This file is the only place that
 * knows those pages, file names and layouts.
 */
const SITE = process.env.NHS_ENGLAND_URL ?? "https://www.england.nhs.uk";
const AREAS = `${SITE}/statistics/statistical-work-areas`;
export const PAGES = {
  emergency: `${AREAS}/ae-waiting-times-and-activity/`,
  ambulance: `${AREAS}/ambulance-quality-indicators/`,
  waiting: `${AREAS}/rtt-waiting-times/`,
};
const REQUEST_TIMEOUT_MS = 60_000;
const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; open-data-dashboard)" };

type Update = DataOf<typeof healthIndicatorUpdated>;
type Point = Update["points"][number];

async function get(url: string, signal?: AbortSignal): Promise<Response> {
  // Links are read out of a page, so make sure one can't send us somewhere else.
  if (!url.startsWith(`${SITE}/`)) throw new Error(`${url.slice(0, 80)} is not on NHS England's site`);
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetch(url, { headers: HEADERS, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.ok) throw new Error(`NHS England responded ${response.status} for ${new URL(url).pathname.slice(-60)}`);
  return response;
}
export const fetchText = async (url: string, signal?: AbortSignal) => (await get(url, signal)).text();
export const fetchBytes = async (url: string, signal?: AbortSignal) => new Uint8Array(await (await get(url, signal)).arrayBuffer());

const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const pad = (n: number) => String(n).padStart(2, "0");
const monthStart = (year: number, month: number) => `${year}-${pad(month)}-01`;
const monthly = (indicator: HealthIndicator, points: Point[]): Update[] =>
  points.length === 0 ? [] : [{ indicator, frequency: "monthly", points: points.sort((a, b) => a.period.localeCompare(b.period)) }];

/** Every link on a page, in the order they appear, without repeats. */
export function linksIn(html: string): string[] {
  const links = [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]!.replaceAll("&amp;", "&"));
  return [...new Set(links)];
}

/** The pages named like "…-2026-27/", newest year first. Each subject keeps a page of files per financial year. */
export function yearPages(html: string, stem: string): string[] {
  const pattern = new RegExp(`/${stem}-(\\d{4})-\\d{2}/?$`);
  const found = new Map<string, number>();
  for (const link of linksIn(html)) {
    const year = pattern.exec(link)?.[1];
    if (year) found.set(link.replace(/\/?$/, "/"), Number(year));
  }
  return [...found].sort((a, b) => b[1] - a[1]).map(([link]) => link);
}

// ---- Ambulances ----

/** The CSV of every ambulance measure for every month since 2017. */
export const ambulanceFile = (html: string) => linksIn(html).find((link) => /\/AmbSYS-to-[^/]*\.csv$/i.test(link)) ?? null;

/** NHS England's codes: the mean response time, in seconds, for each category of call. */
const AMBULANCE_COLUMNS: Record<string, HealthIndicator> = { A25: "ambulanceCategory1", A31: "ambulanceCategory2" };

/** England's mean response times by month, in minutes. A month with no figure (written ".") is skipped. */
export function toAmbulanceUpdates(csv: string, since: string): Update[] {
  const [header = "", ...lines] = csv.trim().split(/\r?\n/);
  const columns = header.split(",").map((column) => column.trim());
  const [year, month, organisation] = ["Year", "Month", "Org Code"].map((name) => columns.indexOf(name)) as [number, number, number];
  if (year < 0 || month < 0 || organisation < 0) throw new Error(`the ambulance file starts "${header.slice(0, 40)}"`);

  return Object.entries(AMBULANCE_COLUMNS).flatMap(([code, indicator]) => {
    const column = columns.indexOf(code);
    if (column < 0) return [];
    const points = lines.flatMap((line): Point[] => {
      // Organisation names can hold commas, but they come after the columns this reads.
      const cells = line.split(",");
      if (cells[organisation]?.trim() !== "Eng") return [];
      const [y, m, seconds] = [Number(cells[year]), Number(cells[month]), Number(cells[column])];
      if (!Number.isInteger(y) || !(m >= 1 && m <= 12) || cells[column]?.trim() === "" || !Number.isFinite(seconds)) return [];
      const period = monthStart(y, m);
      return period >= since ? [{ period, value: Math.round((seconds / 60) * 100) / 100 }] : [];
    });
    return monthly(indicator, points);
  });
}

// ---- Accident and emergency ----

export const emergencyYearPages = (html: string) => yearPages(html, "ae-attendances-and-emergency-admissions");

/**
 * Every CSV on a year's page: one per month. Their names follow no fixed
 * pattern ("November-2026-CSV-…", "Monthly-AE-Nov-25-CSV-revised"), so the
 * month is read from inside each file instead. Listed newest first.
 */
export const emergencyFiles = (html: string) => linksIn(html).filter((link) => /\.csv$/i.test(link));

export interface EmergencyMonth {
  period: string;
  /** Share of everyone who came to A&E who was admitted, transferred or sent home within four hours, in percent. */
  withinFourHours: number;
  /** People who waited more than 12 hours for a bed after the decision to admit them. */
  twelveHourWaits: number;
}

/** One line of a CSV file as its cells. A cell in quotes may hold commas, as some hospital names do. */
function cellsOf(line: string): string[] {
  return [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].slice(0, -1).map(([, cell = ""]) => (cell.startsWith('"') ? cell.slice(1, -1).replaceAll('""', '"') : cell).trim());
}

/** A hospital this busy that reports no four-hour breaches at all isn't reporting them. */
const MAIN_DEPARTMENT_ATTENDANCES = 1000;

/**
 * England's figures from one month's file, which lists every hospital and
 * then a total line. Null when it isn't such a file.
 *
 * The four-hour share is added up from the hospitals rather than read from
 * the total. From May 2019 to May 2023, fourteen hospital trusts trialled
 * other standards and sent no four-hour figures; NHS England leaves them out
 * of its percentage, and counting their patients as all seen in time would
 * flatter it by up to four points.
 */
export function toEmergencyMonth(csv: string): EmergencyMonth | null {
  const [header = "", ...lines] = csv.trim().split(/\r?\n/);
  const columns = cellsOf(header).map((column) => column.toLowerCase());
  const rows = lines.map(cellsOf);
  // "MSitAE-NOVEMBER-2026"
  const named = /-([A-Za-z]+)-(\d{4})$/.exec(rows[0]?.[0] ?? "");
  const month = named ? MONTHS.indexOf(named[1]!.toLowerCase()) : -1;
  // The total is written "TOTAL,TOTAL", "Total ,Total ", with the period first, or with only the name saying "Total".
  const isTotal = (cells: string[]) => cells.slice(0, 4).some((cell) => cell.toLowerCase() === "total");
  const total = rows.find(isTotal);
  if (!named || month < 0 || !total) return null;

  // Older files head the same columns "Number of A&E attendances…" and "Number of attendances over 4hrs…".
  // Walk-in and booked attendances are both counted, as in NHS England's own total.
  const columnsWith = (words: string) => columns.flatMap((column, index) => (column.includes(words) ? [index] : []));
  const [attended, waited] = [columnsWith("a&e attendances"), columnsWith("attendances over 4hrs")];
  const add = (cells: string[], indexes: number[]) => indexes.reduce((all, index) => all + (Number(cells[index]) || 0), 0);

  let [attendances, overFourHours] = [0, 0];
  for (const cells of rows) {
    if (isTotal(cells) || cells.length < columns.length) continue;
    const over = add(cells, waited);
    if (over === 0 && Number(cells[attended[0]!]) > MAIN_DEPARTMENT_ATTENDANCES) continue;
    attendances += add(cells, attended);
    overFourHours += over;
  }
  const twelveHourWaits = Number(total[columns.findIndex((column) => column.includes("12+ hrs from dta"))]);
  if (attended.length === 0 || waited.length === 0 || !(attendances > 0) || !Number.isFinite(twelveHourWaits)) return null;
  return {
    period: monthStart(Number(named[2]), month + 1),
    withinFourHours: Math.round((1 - overFourHours / attendances) * 1000) / 10,
    twelveHourWaits,
  };
}

/** Each month once: the first account of a month wins, which is the newest when files are read in page order. */
export function toEmergencyUpdates(months: EmergencyMonth[]): Update[] {
  const byPeriod = new Map<string, EmergencyMonth>();
  for (const month of months) if (!byPeriod.has(month.period)) byPeriod.set(month.period, month);
  const all = [...byPeriod.values()];
  return [
    ...monthly("aeWithinFourHours", all.map((month) => ({ period: month.period, value: month.withinFourHours }))),
    ...monthly("aeTwelveHourWaits", all.map((month) => ({ period: month.period, value: month.twelveHourWaits }))),
  ];
}

// ---- Waiting for planned treatment ----

export const waitingYearPages = (html: string) => yearPages(html, "rtt-data");

/** The workbook with one row per month since 2007. */
export const waitingFile = (html: string) => linksIn(html).find((link) => /\/RTT-Overview-Timeseries[^/]*\.xlsx$/i.test(link)) ?? null;

/** A month cell: usually an Excel date, but a month with a footnote is typed as text, such as "* Feb-24". */
function sheetMonth(cell: string | undefined): string | null {
  const typed = /([A-Za-z]{3})-(\d{2})\s*$/.exec(cell ?? "");
  if (typed) {
    const month = MONTHS.findIndex((name) => name.startsWith(typed[1]!.toLowerCase()));
    return month < 0 ? null : monthStart(2000 + Number(typed[2]), month + 1);
  }
  const day = excelDay(Number(cell));
  return day && `${day.slice(0, 7)}-01`;
}

/**
 * The size of the waiting list (in millions) and the share waiting less than
 * 18 weeks (in percent), by month. Both are the versions that include NHS
 * England's estimates for hospitals that didn't report, so the series has no
 * artificial dips. Columns are found by their headings, not their position.
 */
export function toWaitingUpdates(rows: SheetRow[], since: string): Update[] {
  const top = rows.findIndex((row) => Object.values(row.cells).some((cell) => cell.trim() === "Month"));
  const headings = rows[top + 1]?.cells;
  if (top < 0 || !headings) throw new Error("the waiting-list sheet has no heading row");
  const month = Object.entries(rows[top]!.cells).find(([, cell]) => cell.trim() === "Month")![0];
  const columnOf = (start: string) => Object.entries(headings).find(([, cell]) => cell.trim().startsWith(start))?.[0];
  const wanted: [HealthIndicator, string | undefined, (value: number) => number][] = [
    // The heading says millions, but the cell holds the count of people.
    ["waitingList", columnOf("Total waiting (mil) with estimates"), (value) => Math.round(value / 1000) / 1000],
    // Held as a fraction in the sheet.
    ["treatedWithin18Weeks", columnOf("% within 18 weeks with estimates"), (value) => Math.round(value * 1000) / 10],
  ];

  return wanted.flatMap(([indicator, column, tidy]) => {
    if (!column) return [];
    const points = rows.slice(top + 2).flatMap((row): Point[] => {
      const period = sheetMonth(row.cells[month]);
      const cell = row.cells[column];
      const value = Number(cell);
      // Early years hold "-" where a figure wasn't collected.
      if (!period || !cell || !Number.isFinite(value) || period < since) return [];
      return [{ period, value: tidy(value) }];
    });
    return monthly(indicator, points);
  });
}
