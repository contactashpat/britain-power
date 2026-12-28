import type { Sql, TransactionSql } from "postgres";
import type { Highlight, Point, Series } from "./notice.ts";

/**
 * This service's own memory, in a schema nothing else reads. It needs each
 * measure's whole history to know a record when it sees one, and the events
 * only carry a stretch at a time. It keeps its own copy rather than read
 * the recorder's tables, so the two services can change independently.
 */
export async function prepare(sql: Sql): Promise<void> {
  await sql.begin(async (tx) => {
    // Two instances starting together must not both create the schema.
    await tx`select pg_advisory_xact_lock(726202)`;
    await tx`create schema if not exists highlights`;
    await tx`
      create table if not exists highlights.point (
        series text             not null,
        period date             not null,
        value  double precision not null,
        primary key (series, period)
      )`;
    await tx`
      create table if not exists highlights.published (
        id           text primary key,
        fingerprint  text not null,
        published_at timestamptz not null default now()
      )`;
  });
}

export const keyOf = (series: Pick<Series, "system" | "country" | "indicator">) => `${series.system}:${series.country}:${series.indicator}`;

/** A summary of a series that changes whenever a figure is added or the newest is revised. */
const shapeOf = async (sql: Sql | TransactionSql, key: string) => {
  const [row] = await sql<{ shape: string }[]>`
    select count(*)::text || '|' || coalesce(max(period)::text, '') || '|' ||
           coalesce((select value::text from highlights.point where series = ${key} order by period desc limit 1), '') as shape
    from highlights.point where series = ${key}`;
  return row!.shape;
};

/**
 * Add an event's figures to what is held, newer accounts replacing older.
 * Returns the whole series when that changed its newest figure or its
 * length, and null when there is nothing new to look at.
 */
export async function remember(sql: Sql, key: string, points: Point[]): Promise<Point[] | null> {
  return sql.begin(async (tx) => {
    const before = await shapeOf(tx, key);
    const rows = points.map((point) => ({ series: key, period: point.period, value: point.value }));
    for (let start = 0; start < rows.length; start += 5000) {
      await tx`
        insert into highlights.point ${tx(rows.slice(start, start + 5000))}
        on conflict (series, period) do update set value = excluded.value`;
    }
    if ((await shapeOf(tx, key)) === before) return null;
    return tx<Point[]>`select period::text, value from highlights.point where series = ${key} order by period`;
  });
}

const fingerprintOf = (highlight: Highlight) => JSON.stringify([highlight.period, highlight.value, highlight.comparedWith, highlight.historyFrom]);

/** True when this highlight, exactly as it is now, has not been published. */
export async function isNews(sql: Sql, highlight: Highlight): Promise<boolean> {
  const [row] = await sql<{ fingerprint: string }[]>`select fingerprint from highlights.published where id = ${highlight.id}`;
  return row?.fingerprint !== fingerprintOf(highlight);
}

export async function markPublished(sql: Sql, highlight: Highlight): Promise<void> {
  await sql`
    insert into highlights.published (id, fingerprint) values (${highlight.id}, ${fingerprintOf(highlight)})
    on conflict (id) do update set fingerprint = excluded.fingerprint, published_at = now()`;
}

export { fingerprintOf };
