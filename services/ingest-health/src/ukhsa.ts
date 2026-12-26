import type { DataOf, HealthFrequency, HealthIndicator, healthIndicatorUpdated } from "@britain-power/events";
import { z } from "zod";

/**
 * The UK Health Security Agency's data dashboard (Open Government Licence,
 * no key). This file is the only place that knows its address, the names it
 * gives its measures and the shape of its answers.
 */
const BASE = process.env.UKHSA_URL ?? "https://api.ukhsa-dashboard.data.gov.uk";
const REQUEST_TIMEOUT_MS = 45_000;
const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; open-data-dashboard)" };
/** A year of daily figures is 366 rows at most, so a second page is rare and a sixth means something is wrong. */
const MOST_PAGES = 5;

type Update = DataOf<typeof healthIndicatorUpdated>;

export interface UkhsaSeries {
  indicator: HealthIndicator;
  frequency: HealthFrequency;
  topic: string;
  metric: string;
}

export const UKHSA_SERIES: UkhsaSeries[] = [
  // People admitted to hospital with flu in a week, for every 100,000 people. Weeks start on a Monday.
  { indicator: "fluAdmissions", frequency: "weekly", topic: "Influenza", metric: "influenza_healthcare_hospitalAdmissionRateByWeek" },
  // The same for RSV, a virus that is hardest on babies and the old.
  { indicator: "rsvAdmissions", frequency: "weekly", topic: "RSV", metric: "RSV_healthcare_admissionRateByWeek" },
  // Share of Covid tests in hospitals that come back positive, averaged over seven days.
  { indicator: "covidPositivity", frequency: "daily", topic: "COVID-19", metric: "COVID-19_testing_positivity7DayRolling" },
];

const rowSchema = z.object({
  age: z.string(),
  sex: z.string(),
  stratum: z.string(),
  date: z.iso.date(),
  metric_value: z.number().nullable(),
  in_reporting_delay_period: z.boolean().default(false),
});
const pageSchema = z.object({ next: z.string().nullable().default(null), results: z.array(rowSchema) });
export type UkhsaRow = z.infer<typeof rowSchema>;

/** Every figure the agency has for one measure in one calendar year, for England, all ages together. */
export async function fetchUkhsa(series: UkhsaSeries, year: number, signal?: AbortSignal): Promise<UkhsaRow[]> {
  const rows: UkhsaRow[] = [];
  let url: string | null =
    `${BASE}/themes/infectious_disease/sub_themes/respiratory/topics/${series.topic}/geography_types/Nation/geographies/England` +
    `/metrics/${series.metric}?page_size=365&age=all&sex=all&year=${year}`;
  for (let page = 0; url && page < MOST_PAGES; page++) {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const response = await fetch(url, { headers: HEADERS, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    if (!response.ok) throw new Error(`the health agency responded ${response.status}`);
    const answer = pageSchema.parse(await response.json());
    rows.push(...answer.results);
    // Only follow a link back to the same place: the address comes from the answer, not from us.
    url = answer.next?.startsWith(BASE) ? answer.next : null;
  }
  return rows;
}

/**
 * The series oldest first. Figures the agency marks as still filling in are
 * left out: the newest week looks low until late reports arrive. Null when
 * nothing is left.
 */
export function toUkhsaUpdate(series: UkhsaSeries, rows: UkhsaRow[]): Update | null {
  const byDay = new Map<string, number>();
  for (const row of rows) {
    if (row.age !== "all" || row.sex !== "all" || row.stratum !== "default") continue;
    if (row.metric_value === null || !Number.isFinite(row.metric_value) || row.in_reporting_delay_period) continue;
    byDay.set(row.date, row.metric_value);
  }
  if (byDay.size === 0) return null;
  return {
    indicator: series.indicator,
    frequency: series.frequency,
    points: [...byDay].map(([period, value]) => ({ period, value })).sort((a, b) => a.period.localeCompare(b.period)),
  };
}
