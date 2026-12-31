import type { Highlights } from "@britain-power/api-contract";
import type { Sql } from "postgres";

/** A highlight is shown for this long after it was first noticed. */
const NEWS_DAYS = 45;
/** More than a page shows: one change to the euro's rate arrives once per euro country, and the page tells it once. */
const MOST = 40;

interface Row {
  id: string;
  system: string;
  country: string;
  indicator: string;
  frequency: string;
  kind: string;
  period: string;
  value: number;
  compared_period: string | null;
  compared_value: number | null;
  history_from: string;
  noticed_at: Date;
}

/** The newest highlights, most recently noticed first; those noticed together are ordered by the figure's date. */
export async function highlights(sql: Sql): Promise<Highlights> {
  const rows = await sql<Row[]>`
    select id, system, country, indicator, frequency, kind, period::text, value,
           compared_period::text, compared_value, history_from::text, noticed_at
    from highlight
    where noticed_at > now() - make_interval(days => ${NEWS_DAYS})
    order by date_trunc('hour', noticed_at) desc, period desc, id
    limit ${MOST}`;
  return {
    highlights: rows.map((row) => ({
      id: row.id,
      system: row.system,
      country: row.country,
      indicator: row.indicator,
      frequency: row.frequency,
      kind: row.kind,
      period: row.period,
      value: row.value,
      comparedWith: row.compared_period !== null && row.compared_value !== null ? { period: row.compared_period, value: row.compared_value } : null,
      historyFrom: row.history_from,
      noticedAt: row.noticed_at.toISOString(),
    })) as Highlights["highlights"],
  };
}
