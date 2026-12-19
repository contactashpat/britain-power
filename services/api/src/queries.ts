import {
  type Outages,
  FREQUENCY_MAX_MINUTES,
  HISTORY_MAX_HOURS,
  type Frequency,
  type StationOutput,
  type GenerationHistory,
  type LatestGeneration,
  type LatestMarket,
  type MarketHistory,
} from "@britain-power/api-contract";
import {
  CARBON_RATINGS,
  fuelSchema,
  INTERCONNECTORS,
  NETWORK_OPERATORS,
  OUTAGE_KINDS,
  type NetworkOperator,
} from "@britain-power/events";
import { z } from "zod";
import { STATIONS } from "@britain-power/stations";
import type { Sql } from "postgres";
import { SOLAR_HOLD_MS, solarAt, type SolarReading } from "./solar.ts";

/**
 * The API reads the tables the recorder writes. Sharing a database couples
 * the two services to one schema; it is accepted here because the API only
 * reads, and everything it returns goes through the api-contract schemas.
 */

/** Solar estimates covering `from` onwards, with enough before it to interpolate from. */
function solarReadings(sql: Sql, from: Date): Promise<SolarReading[]> {
  const since = new Date(from.getTime() - SOLAR_HOLD_MS);
  return sql<{ period_start: Date; mw: number }[]>`
    select period_start, mw from solar_reading where period_start >= ${since} order by period_start`.then(
    (rows) => rows.map((row) => ({ periodStart: row.period_start, mw: row.mw })),
  );
}

export async function latestGeneration(sql: Sql): Promise<LatestGeneration | null> {
  const [latest] = await sql<{ measured_at: Date | null }[]>`
    select max(measured_at) as measured_at from generation_reading`;
  const measuredAt = latest?.measured_at;
  if (!measuredAt) return null;

  const [fuelRows, linkRows, solar] = await Promise.all([
    sql<{ fuel: string; mw: number }[]>`
      select fuel, mw from generation_reading where measured_at = ${measuredAt} order by mw desc`,
    sql<{ interconnector: string; mw: number }[]>`
      select interconnector, mw from interconnector_reading
      where measured_at = ${measuredAt} order by mw desc`,
    solarReadings(sql, measuredAt),
  ]);

  const fuels = fuelRows.map((row) => ({ fuel: fuelSchema.parse(row.fuel), mw: row.mw }));
  const solarMw = solarAt(solar, measuredAt.getTime());
  if (solarMw !== null) fuels.push({ fuel: "solar", mw: Math.round(solarMw) });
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

function historyWindow(hours: number) {
  const bounded = Math.min(Math.max(hours, 1), HISTORY_MAX_HOURS);
  return { hours: bounded, since: new Date(Date.now() - bounded * 60 * 60 * 1000) };
}

export async function generationHistory(sql: Sql, requestedHours: number): Promise<GenerationHistory> {
  const { hours, since } = historyWindow(requestedHours);

  const [fuelRows, linkRows, solar] = await Promise.all([
    sql<{ measured_at: Date; fuel: string; mw: number }[]>`
      select measured_at, fuel, mw from generation_reading
      where measured_at >= ${since} order by measured_at`,
    sql<{ measured_at: Date; import_mw: number; export_mw: number }[]>`
      select measured_at,
             sum(greatest(mw, 0))::float8 as import_mw,
             sum(greatest(-mw, 0))::float8 as export_mw
      from interconnector_reading
      where measured_at >= ${since} group by measured_at`,
    solarReadings(sql, since),
  ]);

  const flows = new Map(linkRows.map((row) => [row.measured_at.getTime(), row]));
  const points = new Map<number, GenerationHistory["points"][number]>();
  for (const row of fuelRows) {
    const time = row.measured_at.getTime();
    let point = points.get(time);
    if (!point) {
      const flow = flows.get(time);
      point = {
        measuredAt: row.measured_at.toISOString(),
        fuels: {},
        importMw: flow?.import_mw ?? 0,
        exportMw: flow?.export_mw ?? 0,
      };
      const solarMw = solarAt(solar, time);
      if (solarMw !== null) point.fuels.solar = Math.round(solarMw);
      points.set(time, point);
    }
    point.fuels[fuelSchema.parse(row.fuel)] = row.mw;
  }
  return { hours, points: [...points.values()] };
}

const ratingSchema = z.enum(CARBON_RATINGS);

export async function latestMarket(sql: Sql): Promise<LatestMarket> {
  const [[price], [carbon], [household]] = await Promise.all([
    sql<{ period_start: Date; gbp_per_mwh: number }[]>`
      select period_start, gbp_per_mwh from price_reading order by period_start desc limit 1`,
    sql<{ period_start: Date; forecast: number; actual: number | null; rating: string }[]>`
      select period_start, forecast_grams_per_kwh as forecast, actual_grams_per_kwh as actual, rating
      from carbon_reading order by period_start desc limit 1`,
    // Prices are known a day ahead, so "latest" means the half-hour we are in.
    sql<{ period_start: Date; pence_per_kwh: number }[]>`
      select period_start, pence_per_kwh from household_price_reading
      where period_start <= now() and period_start > now() - interval '30 minutes'
      order by period_start desc limit 1`,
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
    household: household
      ? { periodStart: household.period_start.toISOString(), pencePerKwh: household.pence_per_kwh }
      : null,
  };
}

export async function marketHistory(sql: Sql, requestedHours: number): Promise<MarketHistory> {
  const { hours, since } = historyWindow(requestedHours);
  const [prices, carbon, household] = await Promise.all([
    sql<{ period_start: Date; gbp_per_mwh: number }[]>`
      select period_start, gbp_per_mwh from price_reading
      where period_start >= ${since} order by period_start`,
    sql<{ period_start: Date; grams: number }[]>`
      select period_start, coalesce(actual_grams_per_kwh, forecast_grams_per_kwh) as grams
      from carbon_reading where period_start >= ${since} order by period_start`,
    sql<{ period_start: Date; pence_per_kwh: number }[]>`
      select period_start, pence_per_kwh from household_price_reading
      where period_start >= ${since} and period_start <= now() order by period_start`,
  ]);
  return {
    hours,
    prices: prices.map((row) => ({ periodStart: row.period_start.toISOString(), gbpPerMwh: row.gbp_per_mwh })),
    carbon: carbon.map((row) => ({ periodStart: row.period_start.toISOString(), gramsPerKwh: row.grams })),
    household: household.map((row) => ({
      periodStart: row.period_start.toISOString(),
      pencePerKwh: row.pence_per_kwh,
    })),
  };
}

/** A plan older than this no longer describes "right now". */
const STATION_OUTPUT_MAX_AGE_MINUTES = 30;

/** Every station on the register, largest output first, then those with no reading. */
export async function stationOutput(sql: Sql): Promise<StationOutput> {
  const rows = await sql<{ station_id: string; measured_at: Date; mw: number }[]>`
    select station_id, measured_at, mw from station_output
    where measured_at > now() - make_interval(mins => ${STATION_OUTPUT_MAX_AGE_MINUTES})`;
  const mwById = new Map(rows.map((row) => [row.station_id, row.mw]));
  const newest = rows.reduce((max, row) => Math.max(max, row.measured_at.getTime()), 0);
  return {
    measuredAt: newest ? new Date(newest).toISOString() : null,
    stations: STATIONS.map(({ id, name, fuel, capacityMw }) => ({
      id,
      name,
      fuel,
      capacityMw,
      mw: mwById.get(id) ?? null,
    })).sort((a, b) => (b.mw ?? -Infinity) - (a.mw ?? -Infinity) || b.capacityMw - a.capacityMw),
  };
}

export async function frequency(sql: Sql, requestedMinutes: number): Promise<Frequency> {
  const minutes = Math.min(Math.max(requestedMinutes, 1), FREQUENCY_MAX_MINUTES);
  const rows = await sql<{ measured_at: Date; hz: number }[]>`
    select measured_at, hz from frequency_reading
    where measured_at > now() - make_interval(mins => ${minutes}) order by measured_at`;
  return { minutes, points: rows.map((row) => ({ measuredAt: row.measured_at.toISOString(), hz: row.hz })) };
}

/** A list of cuts older than this may no longer be true. */
const OUTAGES_MAX_AGE_MS = 30 * 60 * 1000;
const outageKindSchema = z.enum(OUTAGE_KINDS);

export async function outages(sql: Sql): Promise<Outages> {
  const [reports, rows] = await Promise.all([
    sql<{ operator: string; observed_at: Date }[]>`select operator, observed_at from outage_report`,
    sql<
      {
        operator: string;
        id: string;
        kind: string;
        started_at: Date | null;
        estimated_restore_at: Date | null;
        customers: number;
        area: string | null;
        lon: number | null;
        lat: number | null;
      }[]
    >`select * from outage order by customers desc, id`,
  ]);
  const observedAt = new Map(reports.map((report) => [report.operator, report.observed_at]));
  const operators = (Object.keys(NETWORK_OPERATORS) as NetworkOperator[]).map((id) => {
    const observed = observedAt.get(id) ?? null;
    return {
      id,
      ...NETWORK_OPERATORS[id],
      observedAt: observed?.toISOString() ?? null,
      current: observed !== null && Date.now() - observed.getTime() <= OUTAGES_MAX_AGE_MS,
    };
  });
  const current = new Set(operators.filter((operator) => operator.current).map((operator) => operator.id as string));
  return {
    operators,
    outages: rows
      .filter((row) => current.has(row.operator))
      .map((row) => ({
        operator: row.operator,
        id: row.id,
        kind: outageKindSchema.parse(row.kind),
        startedAt: row.started_at?.toISOString() ?? null,
        estimatedRestoreAt: row.estimated_restore_at?.toISOString() ?? null,
        customers: row.customers,
        area: row.area,
        position: row.lon !== null && row.lat !== null ? { lon: row.lon, lat: row.lat } : null,
      })),
  };
}
