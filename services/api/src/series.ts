import type { Sql } from "postgres";

/** The pair of tables a family of slowly-moving measures is kept in: one row per measure, one per figure. */
export interface SeriesTables {
  measures: string;
  points: string;
  /** For tables that hold more than one country: the one to read. */
  country?: string;
}

export interface SeriesHistory {
  frequency: string;
  /** The oldest figure held, whatever stretch was asked for. */
  earliest: string;
  /** True when a daily measure is given as the last figure of each month. */
  monthEnds: boolean;
  /** Oldest first. */
  points: { period: string; value: number }[];
}

/** A daily measure over more days than this is sent as month-end figures: a chart can't show more anyway. */
const MOST_DAILY_POINTS = 1500;

/**
 * One measure from `from` onwards, or all of it when `from` is null. Null
 * when the measure has no figures yet. Shared by every family of measures
 * stored this way; the table names come from code, never from a request.
 */
export async function seriesHistory(sql: Sql, tables: SeriesTables, id: string, from: string | null): Promise<SeriesHistory | null> {
  const since = from ?? "0001-01-01";
  const { country } = tables;
  // One country's rows only, in tables that have the column.
  const ofCountry = (alias?: string) => (country === undefined ? sql`` : alias ? sql`and ${sql(alias)}.country = ${country}` : sql`and country = ${country}`);
  const sameCountry = country === undefined ? sql`` : sql`and p.country = i.country`;
  const [about] = await sql<{ frequency: string; earliest: string | null; held: number }[]>`
    select i.frequency, min(p.period)::text as earliest, count(*) filter (where p.period >= ${since}::date)::int as held
    from ${sql(tables.measures)} i left join ${sql(tables.points)} p on p.indicator = i.indicator ${sameCountry}
    where i.indicator = ${id} ${ofCountry("i")}
    group by i.frequency`;
  if (!about?.earliest) return null;
  const monthEnds = about.frequency === "daily" && about.held > MOST_DAILY_POINTS;

  const points = monthEnds
    ? await sql<{ period: string; value: number }[]>`
        select distinct on (date_trunc('month', period)) period::text, value from ${sql(tables.points)}
        where indicator = ${id} and period >= ${since}::date ${ofCountry()}
        order by date_trunc('month', period), period desc`
    : await sql<{ period: string; value: number }[]>`
        select period::text, value from ${sql(tables.points)}
        where indicator = ${id} and period >= ${since}::date ${ofCountry()}
        order by period`;
  return { frequency: about.frequency, earliest: about.earliest, monthEnds, points: points.map(({ period, value }) => ({ period, value })) };
}
