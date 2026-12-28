import type { FinancesHistory, FinancesLatest } from "@britain-power/api-contract";
import { FINANCES_INDICATORS, type FinancesIndicator } from "@britain-power/events";
import type { Sql } from "postgres";
import { seriesHistory } from "./series.ts";

/** How much history to send with the newest figures, for the small charts. */
const HISTORY_YEARS = 15;
const TABLES = { measures: "finances_indicator", points: "finances_point" };

/** The day `years` before `day`, both as "2026-11-01". */
const yearsBefore = (day: string, years: number) => `${Number(day.slice(0, 4)) - years}${day.slice(4)}`;

/** Every measure that has figures, in the site's order. Days are read as text: a date has no time zone. */
export async function financesLatest(sql: Sql): Promise<FinancesLatest> {
  const [indicators, points] = await Promise.all([
    sql<{ indicator: string; released_on: string | null; next_release_on: string | null }[]>`
      select indicator, released_on::text, next_release_on::text from finances_indicator`,
    sql<{ indicator: string; period: string; value: number }[]>`
      select indicator, period::text, value from finances_point
      where period > current_date - make_interval(years => ${HISTORY_YEARS + 1})
      order by indicator, period`,
  ]);
  const pointsOf = Map.groupBy(points, (point) => point.indicator);

  return {
    indicators: FINANCES_INDICATORS.flatMap((id) => {
      const about = indicators.find((each) => each.indicator === id);
      const all = (pointsOf.get(id) ?? []).map(({ period, value }) => ({ period, value }));
      const latest = all.at(-1);
      if (!about || !latest) return [];
      return [
        {
          id,
          frequency: "monthly" as const,
          releasedOn: about.released_on,
          nextReleaseOn: about.next_release_on,
          latest,
          previous: all.at(-2) ?? null,
          yearAgo: all.find((point) => point.period === yearsBefore(latest.period, 1)) ?? null,
          history: all.filter((point) => point.period >= yearsBefore(latest.period, HISTORY_YEARS)),
        },
      ];
    }),
  };
}

/** One measure from `from` onwards, or all of it when `from` is null. Null when the measure has no figures yet. */
export async function financesHistory(sql: Sql, id: FinancesIndicator, from: string | null): Promise<FinancesHistory | null> {
  const history = await seriesHistory(sql, TABLES, id, from);
  return history && { ...history, id, frequency: "monthly" };
}
