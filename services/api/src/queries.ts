import {
  HISTORY_MAX_HOURS,
  type GenerationHistory,
  type LatestGeneration,
  type LatestMarket,
} from "@britain-power/api-contract";
import { CARBON_RATINGS, fuelSchema, INTERCONNECTORS } from "@britain-power/events";
import { z } from "zod";
import type { Sql } from "postgres";

/**
 * The API reads the tables the recorder writes. Sharing a database couples
 * the two services to one schema; it is accepted here because the API only
 * reads, and everything it returns goes through the api-contract schemas.
 */

export async function latestGeneration(sql: Sql): Promise<LatestGeneration | null> {
  const [latest] = await sql<{ measured_at: Date | null }[]>`
    select max(measured_at) as measured_at from generation_reading`;
  const measuredAt = latest?.measured_at;
  if (!measuredAt) return null;

  const [fuelRows, linkRows] = await Promise.all([
    sql<{ fuel: string; mw: number }[]>`
      select fuel, mw from generation_reading where measured_at = ${measuredAt} order by mw desc`,
    sql<{ interconnector: string; mw: number }[]>`
      select interconnector, mw from interconnector_reading
      where measured_at = ${measuredAt} order by mw desc`,
  ]);

  const fuels = fuelRows.map((row) => ({ fuel: fuelSchema.parse(row.fuel), mw: row.mw }));
  const interconnectors = linkRows.map((row) => ({
    id: row.interconnector,
    name: INTERCONNECTORS[row.interconnector]?.name ?? row.interconnector,
    country: INTERCONNECTORS[row.interconnector]?.country ?? "Unknown",
    mw: row.mw,
  }));

  const generationMw = fuels.reduce((total, f) => total + f.mw, 0);
  const importMw = interconnectors.reduce((total, l) => total + Math.max(l.mw, 0), 0);
  const exportMw = interconnectors.reduce((total, l) => total + Math.max(-l.mw, 0), 0);

  return {
    measuredAt: measuredAt.toISOString(),
    fuels,
    interconnectors,
    totals: { generationMw, importMw, exportMw, supplyMw: generationMw + importMw - exportMw },
  };
}

export async function generationHistory(sql: Sql, hours: number): Promise<GenerationHistory> {
  const bounded = Math.min(Math.max(hours, 1), HISTORY_MAX_HOURS);
  const since = new Date(Date.now() - bounded * 60 * 60 * 1000);

  const [fuelRows, linkRows] = await Promise.all([
    sql<{ measured_at: Date; fuel: string; mw: number }[]>`
      select measured_at, fuel, mw from generation_reading
      where measured_at >= ${since} order by measured_at`,
    sql<{ measured_at: Date; mw: number }[]>`
      select measured_at, sum(mw)::float8 as mw from interconnector_reading
      where measured_at >= ${since} group by measured_at`,
  ]);

  const netImport = new Map(linkRows.map((row) => [row.measured_at.getTime(), row.mw]));
  const points = new Map<number, GenerationHistory["points"][number]>();
  for (const row of fuelRows) {
    const time = row.measured_at.getTime();
    let point = points.get(time);
    if (!point) {
      point = { measuredAt: row.measured_at.toISOString(), fuels: {}, netImportMw: netImport.get(time) ?? 0 };
      points.set(time, point);
    }
    point.fuels[fuelSchema.parse(row.fuel)] = row.mw;
  }
  return { hours: bounded, points: [...points.values()] };
}

const ratingSchema = z.enum(CARBON_RATINGS);

export async function latestMarket(sql: Sql): Promise<LatestMarket> {
  const [[price], [carbon]] = await Promise.all([
    sql<{ period_start: Date; gbp_per_mwh: number }[]>`
      select period_start, gbp_per_mwh from price_reading order by period_start desc limit 1`,
    sql<{ period_start: Date; forecast: number; actual: number | null; rating: string }[]>`
      select period_start, forecast_grams_per_kwh as forecast, actual_grams_per_kwh as actual, rating
      from carbon_reading order by period_start desc limit 1`,
  ]);
  return {
    price: price
      ? { periodStart: price.period_start.toISOString(), gbpPerMwh: price.gbp_per_mwh }
      : null,
    carbon: carbon
      ? {
          periodStart: carbon.period_start.toISOString(),
          gramsPerKwh: carbon.actual ?? carbon.forecast,
          isForecast: carbon.actual === null,
          rating: ratingSchema.parse(carbon.rating),
        }
      : null,
  };
}
