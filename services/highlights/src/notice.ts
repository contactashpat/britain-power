import type { Country, DataOf, highlightNoticed, HighlightKind, HighlightSystem } from "@britain-power/events";

export type Highlight = DataOf<typeof highlightNoticed>;

export interface Point {
  period: string;
  value: number;
}

/** Everything held about one measure, oldest figure first. */
export interface Series {
  system: HighlightSystem;
  country: Country;
  indicator: string;
  frequency: Highlight["frequency"];
  points: Point[];
}

/** A record must reach back at least this far to be worth saying. */
export const RECORD_YEARS = 5;

/** A change to a set figure is news for this long. */
const CHANGE_DAYS = 45;

/**
 * How old a measure's newest figure can be and still be its current one.
 * Monthly and quarterly figures come out weeks after the period they
 * describe, and then stand until the next ones. Anything older is history
 * being loaded, not news.
 */
const CURRENT_DAYS: Record<Highlight["frequency"], number> = { daily: 10, weekly: 21, monthly: 130, quarterly: 250 };

/**
 * Money counted in pounds of the day grows with prices and the economy, so
 * it is at a record most months and that says nothing. Borrowing and debt
 * against the economy are not on this list: they rise and fall.
 */
const ALWAYS_RISING = new Set(["finances:debt", "finances:receipts", "finances:spending", "finances:debtInterest", "finances:benefits", "finances:incomeTax", "finances:nationalInsurance", "finances:vat", "finances:corporationTax"]);

/** Figures that somebody sets, and that stay put between decisions. */
const SET_BY_DECISION = new Set(["economy:bankRate"]);

const DAY_MS = 86_400_000;
const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / DAY_MS;
/** "2021-03-01" moved on by a number of years. */
const yearsAfter = (day: string, years: number) => `${Number(day.slice(0, 4)) + years}${day.slice(4)}`;

const idOf = (series: Series, kind: HighlightKind, key: string) => `${series.system}:${series.country}:${series.indicator}:${kind}:${key}`;

/**
 * Whether the newest figure is the highest (or lowest) for at least
 * RECORD_YEARS. A figure that only matches an old one is not a record over
 * it: the search stops at the last time the measure was at least this high.
 */
function record(series: Series, kind: "highest" | "lowest"): Highlight | null {
  const { points, frequency } = series;
  const newest = points.at(-1)!;
  const reached = (point: Point) => (kind === "highest" ? point.value >= newest.value : point.value <= newest.value);
  const last = points.findLast((point, index) => index < points.length - 1 && reached(point)) ?? null;
  // With no earlier match the record runs to the start of the figures held, so they must go back far enough.
  const standsFrom = last?.period ?? points[0]!.period;
  if (yearsAfter(standsFrom, RECORD_YEARS) > newest.period) return null;
  return {
    // A daily measure on a run sets a record every day: one highlight a month is enough.
    id: idOf(series, kind, frequency === "daily" ? newest.period.slice(0, 7) : newest.period),
    system: series.system,
    country: series.country,
    indicator: series.indicator,
    frequency,
    kind,
    period: newest.period,
    value: newest.value,
    comparedWith: last,
    historyFrom: points[0]!.period,
  };
}

/** The most recent change to a figure that is set by decision, if it is recent enough to be news. */
function change(series: Series, today: string): Highlight | null {
  const { points } = series;
  const at = points.findLastIndex((point, index) => index > 0 && point.value !== points[index - 1]!.value);
  if (at < 1) return null;
  const [before, after] = [points[at - 1]!, points[at]!];
  if (daysBetween(after.period, today) > CHANGE_DAYS) return null;
  const kind = after.value > before.value ? "raised" : "lowered";
  return {
    id: idOf(series, kind, after.period),
    system: series.system,
    country: series.country,
    indicator: series.indicator,
    frequency: series.frequency,
    kind,
    period: after.period,
    value: after.value,
    comparedWith: before,
    historyFrom: points[0]!.period,
  };
}

/**
 * What is worth pointing out about a measure as it stands on `today`
 * ("2026-12-28"). Looks only at the newest figure, so running it again on
 * the same figures gives the same highlights with the same ids.
 */
export function notice(series: Series, today: string): Highlight[] {
  const newest = series.points.at(-1);
  if (!newest || daysBetween(newest.period, today) > CURRENT_DAYS[series.frequency]) return [];
  const name = `${series.system}:${series.indicator}`;

  if (SET_BY_DECISION.has(name)) {
    // A rate at its highest for years is told by the change that took it there.
    const changed = change(series, today);
    return changed ? [changed] : [];
  }
  if (ALWAYS_RISING.has(name)) return [];
  return [record(series, "highest"), record(series, "lowest")].filter((found) => found !== null);
}
