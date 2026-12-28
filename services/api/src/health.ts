import type { HealthHistory, HealthLatest } from "@britain-power/api-contract";
import { HEALTH_FREQUENCIES, HEALTH_INDICATORS, type HealthFrequency, type HealthIndicator } from "@britain-power/events";
import type { Sql } from "postgres";
import { z } from "zod";
import { seriesHistory } from "./series.ts";

const frequencySchema = z.enum(HEALTH_FREQUENCIES);
/** How much history to send for a chart. Illnesses come and go each winter, so a few winters show the pattern. */
const HISTORY_YEARS: Record<HealthFrequency, number> = { daily: 2, weekly: 4, monthly: 15 };
const LONGEST_YEARS = Math.max(...Object.values(HISTORY_YEARS));

/** The day `years` before `day`, both as "2026-12-23". */
const yearsBefore = (day: string, years: number) => `${Number(day.slice(0, 4)) - years}${day.slice(4)}`;

/** Every measure that has figures, in the site's order. Days are read as text: a date has no time zone. */
export async function healthLatest(sql: Sql): Promise<HealthLatest> {
  const [indicators, points] = await Promise.all([
    sql<{ indicator: string; frequency: string }[]>`select indicator, frequency from health_indicator`,
    sql<{ indicator: string; period: string; value: number }[]>`
      select indicator, period::text, value from health_point
      where period > current_date - make_interval(years => ${LONGEST_YEARS + 1})
      order by indicator, period`,
  ]);
  const pointsOf = Map.groupBy(points, (point) => point.indicator);

  return {
    indicators: HEALTH_INDICATORS.flatMap((id) => {
      const about = indicators.find((each) => each.indicator === id);
      const all = (pointsOf.get(id) ?? []).map(({ period, value }) => ({ period, value }));
      const latest = all.at(-1);
      if (!about || !latest) return [];
      const frequency = frequencySchema.parse(about.frequency);
      const from = yearsBefore(latest.period, HISTORY_YEARS[frequency]);
      // Weeks don't fall on the same dates each year: the last figure on or before that date stands in.
      const yearAgo = all.findLast((point) => point.period <= yearsBefore(latest.period, 1));
      return [{ id, frequency, latest, previous: all.at(-2) ?? null, yearAgo: yearAgo ?? null, history: all.filter((point) => point.period >= from) }];
    }),
  };
}

/** One measure from `from` onwards, or all of it when `from` is null. Null when the measure has no figures yet. */
export async function healthHistory(sql: Sql, id: HealthIndicator, from: string | null): Promise<HealthHistory | null> {
  const history = await seriesHistory(sql, { measures: "health_indicator", points: "health_point" }, id, from);
  return history && { ...history, id, frequency: frequencySchema.parse(history.frequency) };
}
