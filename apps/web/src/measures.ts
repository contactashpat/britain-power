/**
 * What the economy and health pages share: both follow a handful of
 * slowly-moving measures, each a series of dated figures. A "kit" describes
 * one such family, so the history and compare pages can be written once.
 */

export interface Point {
  period: string;
  value: number;
}

export type Frequency = "daily" | "weekly" | "monthly" | "quarterly";

/** A measure's newest figures. */
export interface MeasureLatest<Id extends string> {
  id: Id;
  frequency: Frequency;
  latest: Point;
  previous: Point | null;
  yearAgo: Point | null;
  history: Point[];
}

/** A measure over a stretch of time. */
export interface MeasureHistory<Id extends string> {
  id: Id;
  frequency: Frequency;
  earliest: string;
  monthEnds: boolean;
  points: Point[];
}

export interface HistoricEvent<Id extends string> {
  /** The day it happened, or began. */
  date: string;
  /** A few words, for the chart. */
  label: string;
  /** What happened, in a sentence or two. Says what was going on, not that it caused what the chart shows. */
  detail: string;
  /** The measures whose charts it is marked on. */
  measures: Id[];
}

/** Measures that share a chart on the compare page. They must share a unit and a scale, so no chart needs two axes. */
export interface ComparePanel<Id extends string> {
  title: string;
  note: string;
  measures: Id[];
}

export interface MeasureKit<Id extends string> {
  /** Where the family's pages live. */
  basePath: "/economy" | "/health" | "/finances";
  /** The family in a word, for "All economy measures". */
  name: string;
  compareTitle: string;
  /** Every measure, in the order pages show them. */
  order: Id[];
  compareDefault: Id[];
  wording: Record<Id, { label: string; meaning: string; about: string; source: string; fromZero: boolean }>;
  formatValue: (id: Id, value: number) => string;
  formatTick: (id: Id, value: number) => string;
  /** The stretch of time a figure covers, in words. */
  periodLabel: (id: Id, frequency: Frequency, period: string) => string;
  changeLine: (indicator: MeasureLatest<Id>) => string | null;
  /** Measures with the same answer here are written the same way, so a shared axis can carry the unit. */
  unitOf: (id: Id) => string;
  panels: ComparePanel<Id>[];
  /** One colour per measure for the grouped charts. Measures that share a panel never share a colour. */
  colours: Record<Id, string>;
  /** One colour per measure when all of them share a chart. */
  oneChartColours: Record<Id, string>;
  events: HistoricEvent<Id>[];
  /** Said on the compare page about measures that have more than one figure a month. */
  sampledNote: string;
}

export interface Extremes {
  highest: Point;
  lowest: Point;
  average: number;
}

/** The highest and lowest figures in a stretch, and the average. The first time a level was reached wins. Null for an empty stretch. */
export function extremes(points: Point[]): Extremes | null {
  if (points.length === 0) return null;
  let [highest, lowest, sum] = [points[0]!, points[0]!, 0];
  for (const point of points) {
    if (point.value > highest.value) highest = point;
    if (point.value < lowest.value) lowest = point;
    sum += point.value;
  }
  return { highest, lowest, average: sum / points.length };
}

/** The measures named in an address, in page order, without repeats or unknown names. The default when none is left. */
export function chosenFrom<Id extends string>(order: Id[], fallback: Id[], text: unknown): Id[] {
  const asked = typeof text === "string" ? text.split(",") : [];
  const known = order.filter((id) => asked.includes(id));
  return known.length > 0 ? known : fallback;
}

/** The selection with one measure switched on or off. The last one can't be switched off. */
export function toggledIn<Id extends string>(order: Id[], shown: Id[], id: Id): Id[] {
  const next = shown.includes(id) ? shown.filter((each) => each !== id) : [...shown, id];
  return next.length === 0 ? shown : order.filter((each) => next.includes(each));
}

/** "2026-12-23" as the first day of its month. */
const monthOf = (period: string) => `${period.slice(0, 7)}-01`;

/**
 * Several measures on one shared row of months, so charts of them line up.
 * A month takes the measure's last figure within it: the month-end for a
 * daily measure, and nothing in the two months a quarterly one skips.
 */
export function onMonths<Id extends string>(series: { id: Id; points: Point[] }[]): { months: string[]; values: Partial<Record<Id, (number | null)[]>> } {
  const byMonth = series.map(({ points }) => new Map(points.map((point) => [monthOf(point.period), point.value])));
  const all = byMonth.flatMap((each) => [...each.keys()]).sort();
  const [first, last] = [all[0], all.at(-1)];
  if (!first || !last) return { months: [], values: {} };

  const months: string[] = [];
  for (let [year, month] = [Number(first.slice(0, 4)), Number(first.slice(5, 7))]; ; month === 12 ? (year++, (month = 1)) : month++) {
    const key = `${year}-${String(month).padStart(2, "0")}-01`;
    months.push(key);
    if (key >= last) break;
  }
  return {
    months,
    values: Object.fromEntries(series.map(({ id }, index) => [id, months.map((month) => byMonth[index]!.get(month) ?? null)])) as Partial<
      Record<Id, (number | null)[]>
    >,
  };
}

/**
 * A series stretched to run from 0 at its lowest figure to 100 at its
 * highest, so measures in different units can be drawn on one chart. Only
 * the timing of rises and falls can be compared this way, not the heights.
 * `back` turns a drawn value into the real figure again.
 */
export function rescaled(values: (number | null)[]): { values: (number | null)[]; back: (drawn: number) => number } {
  const real = values.filter((value) => value !== null);
  const [low, high] = [Math.min(...real), Math.max(...real)];
  const span = high - low;
  // A series that never moves is drawn along the middle.
  if (real.length === 0 || span === 0) return { values: values.map((value) => (value === null ? null : 50)), back: () => (real.length ? low : 0) };
  return { values: values.map((value) => (value === null ? null : ((value - low) / span) * 100)), back: (drawn) => low + (drawn / 100) * span };
}

/** The events marked on any of several measures between two days, oldest first. */
export const eventsBetween = <Id extends string>(events: HistoricEvent<Id>[], measures: Id[], from: string, to: string) =>
  events.filter((event) => event.measures.some((measure) => measures.includes(measure)) && event.date >= from && event.date <= to);
