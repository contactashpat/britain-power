import { z } from "zod";

/**
 * The Office for National Statistics' time series (Open Government Licence,
 * no key). Every series has a four-letter code and lives in a dataset; the
 * site serves each one whole, with its release dates. This package is the
 * only place that knows the address and the shape of the answer, so every
 * reader that uses the ONS shares it.
 */
const ONS = process.env.ONS_URL ?? "https://api.beta.ons.gov.uk";
const REQUEST_TIMEOUT_MS = 45_000;
const HEADERS = { "user-agent": "Mozilla/5.0 (compatible; open-data-dashboard)" };

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const pad = (n: number) => String(n).padStart(2, "0");

const onsPoint = z.object({ date: z.string(), value: z.string() });
const onsSchema = z.object({
  description: z.object({ releaseDate: z.string().optional(), nextRelease: z.string().optional() }),
  months: z.array(onsPoint).default([]),
  quarters: z.array(onsPoint).default([]),
});
export type OnsAnswer = z.infer<typeof onsSchema>;

export interface OnsPoint {
  /** The first day of the month or quarter. */
  period: string;
  value: number;
}

/** One series, by where it lives on the ONS site: "/economy/…/timeseries/d7g7/mm23". */
export async function fetchOns(path: string, signal?: AbortSignal): Promise<OnsAnswer> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetch(`${ONS}/v1/data?uri=${path}`, { headers: HEADERS, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.ok) throw new Error(`the ONS responded ${response.status}`);
  return onsSchema.parse(await response.json());
}

/** "2026 NOV" or "2026 Q3" as the first day of that month or quarter. Null for anything else. */
function onsPeriod(date: string): string | null {
  const [year, part = ""] = date.trim().split(/\s+/);
  if (!/^\d{4}$/.test(year ?? "")) return null;
  const month = part.startsWith("Q") ? (Number(part.slice(1)) - 1) * 3 : MONTHS.indexOf(part.toUpperCase());
  return Number.isInteger(month) && month >= 0 && month < 12 ? `${year}-${pad(month + 1)}-01` : null;
}

/** "20 January 2027" as "2027-01-20". Null when the ONS writes something else, such as "To be announced". */
function onsDay(text: string | undefined): string | null {
  const match = /^(\d{1,2}) ([A-Za-z]+) (\d{4})$/.exec(text?.trim() ?? "");
  if (!match) return null;
  const month = MONTHS.indexOf(match[2]!.slice(0, 3).toUpperCase());
  return month < 0 ? null : `${match[3]}-${pad(month + 1)}-${pad(Number(match[1]))}`;
}

/** The monthly or quarterly figures from `since` onwards, oldest first. Blanks and odd dates are left out. */
export function onsPoints(answer: OnsAnswer, frequency: "monthly" | "quarterly", since: string): OnsPoint[] {
  return (frequency === "monthly" ? answer.months : answer.quarters)
    .flatMap((each): OnsPoint[] => {
      const period = onsPeriod(each.date);
      const value = Number(each.value);
      return period && period >= since && each.value.trim() !== "" && Number.isFinite(value) ? [{ period, value }] : [];
    })
    .sort((a, b) => a.period.localeCompare(b.period));
}

/** The day the series was last published and the day the next figures are due. Null where the ONS doesn't say. */
export function onsReleases(answer: OnsAnswer): { releasedOn: string | null; nextReleaseOn: string | null } {
  return {
    releasedOn: /^\d{4}-\d{2}-\d{2}/.test(answer.description.releaseDate ?? "") ? answer.description.releaseDate!.slice(0, 10) : null,
    nextReleaseOn: onsDay(answer.description.nextRelease),
  };
}
