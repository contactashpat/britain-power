import type { EconomyHistory, EconomyLatest } from "@britain-power/api-contract";
import { ECONOMY_FREQUENCIES, ECONOMY_INDICATORS, type EconomyFrequency, type EconomyIndicator } from "@britain-power/events";
import type { Sql } from "postgres";
import { z } from "zod";

const frequencySchema = z.enum(ECONOMY_FREQUENCIES);
/** How much history to send for a chart: enough to show the shape without sending every day for decades. */
const HISTORY_YEARS: Record<EconomyFrequency, number> = { daily: 2, monthly: 15, quarterly: 15 };
const LONGEST_YEARS = Math.max(...Object.values(HISTORY_YEARS));

/** The day a year before `day`, both as "2026-12-23". */
const yearBefore = (day: string) => `${Number(day.slice(0, 4)) - 1}${day.slice(4)}`;

/** Every measure that has figures, in the site's order. Days are read as text: a date has no time zone. */
export async function economyLatest(sql: Sql): Promise<EconomyLatest> {
  const [indicators, points] = await Promise.all([
    sql<{ indicator: string; frequency: string; released_on: string | null; next_release_on: string | null }[]>`
      select indicator, frequency, released_on::text, next_release_on::text from economy_indicator`,
    sql<{ indicator: string; period: string; value: number }[]>`
      select indicator, period::text, value from economy_point
      where period > current_date - make_interval(years => ${LONGEST_YEARS})
      order by indicator, period`,
  ]);
  const pointsOf = Map.groupBy(points, (point) => point.indicator);

  return {
    indicators: ECONOMY_INDICATORS.flatMap((id) => {
      const about = indicators.find((each) => each.indicator === id);
      const all = (pointsOf.get(id) ?? []).map(({ period, value }) => ({ period, value }));
      const latest = all.at(-1);
      if (!about || !latest) return [];
      const frequency = frequencySchema.parse(about.frequency);
      const from = `${Number(latest.period.slice(0, 4)) - HISTORY_YEARS[frequency]}${latest.period.slice(4)}`;
      // For a daily measure the same date last year may have been a weekend: the last figure before it stands in.
      const yearAgo = all.findLast((point) => point.period <= yearBefore(latest.period));
      return [
        {
          id,
          frequency,
          releasedOn: about.released_on,
          nextReleaseOn: about.next_release_on,
          latest,
          previous: all.at(-2) ?? null,
          yearAgo: yearAgo ?? null,
          history: all.filter((point) => point.period >= from),
        },
      ];
    }),
  };
}

/** A daily measure over more days than this is sent as month-end figures: a chart can't show more anyway. */
const MOST_DAILY_POINTS = 1500;

/**
 * One measure from `from` onwards, or all of it when `from` is null. Null
 * when the measure has no figures yet.
 */
export async function economyHistory(sql: Sql, id: EconomyIndicator, from: string | null): Promise<EconomyHistory | null> {
  const [about] = await sql<{ frequency: string; earliest: string | null; held: number }[]>`
    select i.frequency, min(p.period)::text as earliest, count(*) filter (where p.period >= ${from ?? "0001-01-01"}::date)::int as held
    from economy_indicator i left join economy_point p using (indicator)
    where i.indicator = ${id}
    group by i.frequency`;
  if (!about?.earliest) return null;
  const frequency = frequencySchema.parse(about.frequency);
  const monthEnds = frequency === "daily" && about.held > MOST_DAILY_POINTS;

  const points = monthEnds
    ? await sql<{ period: string; value: number }[]>`
        select distinct on (date_trunc('month', period)) period::text, value from economy_point
        where indicator = ${id} and period >= ${from ?? "0001-01-01"}::date
        order by date_trunc('month', period), period desc`
    : await sql<{ period: string; value: number }[]>`
        select period::text, value from economy_point
        where indicator = ${id} and period >= ${from ?? "0001-01-01"}::date
        order by period`;
  return { id, frequency, earliest: about.earliest, monthEnds, points: points.map(({ period, value }) => ({ period, value })) };
}
