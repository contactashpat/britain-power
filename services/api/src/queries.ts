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
  EUROPE_SOURCES,
  FLOOD_SEVERITIES,
  WEATHER_WARNING_LEVELS,
  OUTAGE_KINDS,
  type NetworkOperator,
} from "@britain-power/events";
import { BRITAIN, EUROPE_COUNTRIES } from "@britain-power/europe-grid";
import { z } from "zod";
import { GAS_ENTRY_POINTS } from "@britain-power/gas-network";
import { METERED_WIND_FARMS, STATIONS } from "@britain-power/stations";
import type { GasHistory, GasLatest, EuropeLatest, RainHistory, RiverState, WaterLatest, WeatherLatest } from "@britain-power/api-contract";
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
  const rows = await sql<{ station_id: string; measured_at: Date; mw: number; turned_down_mw: number }[]>`
    select station_id, measured_at, mw, turned_down_mw from station_output
    where measured_at > now() - make_interval(mins => ${STATION_OUTPUT_MAX_AGE_MINUTES})`;
  const byId = new Map(rows.map((row) => [row.station_id, row]));
  const newest = rows.reduce((max, row) => Math.max(max, row.measured_at.getTime()), 0);
  return {
    measuredAt: newest ? new Date(newest).toISOString() : null,
    stations: STATIONS.map(({ id, name, fuel, capacityMw }) => ({
      id,
      name,
      fuel,
      capacityMw,
      mw: byId.get(id)?.mw ?? null,
      turnedDownMw: byId.get(id)?.turned_down_mw ?? 0,
    })).sort((a, b) => (b.mw ?? -Infinity) - (a.mw ?? -Infinity) || b.capacityMw - a.capacityMw),
    windFarms: METERED_WIND_FARMS.flatMap(({ id, name, capacityMw }) => {
      const row = byId.get(id);
      return row ? [{ id, name, capacityMw, mw: row.mw, turnedDownMw: row.turned_down_mw }] : [];
    }),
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

const entryPointById = new Map(GAS_ENTRY_POINTS.map((point) => [point.id, point]));

export async function gasLatest(sql: Sql): Promise<GasLatest> {
  const [[reading], [daily]] = await Promise.all([
    sql<
      {
        measured_at: Date;
        supply: number;
        demand: number;
        linepack: number;
        local: number;
        power_stations: number;
        industry: number;
        storage: number;
        exports: number;
        export_ireland: number | null;
        export_belgium: number | null;
        export_netherlands: number | null;
      }[]
    >`select * from gas_flow_reading order by measured_at desc limit 1`,
    // Days are read as text: a date has no time zone to be shifted by.
    sql<
      {
        price_gas_day: string | null;
        price_pence_per_kwh: number | null;
        storage_gas_day: string | null;
        storage_stock_kwh: number | null;
        storage_space_kwh: number | null;
        linepack_gas_day: string | null;
        linepack_opening: number | null;
        linepack_predicted_close: number | null;
        balancing_notice: boolean | null;
      }[]
    >`
      select price_gas_day::text, price_pence_per_kwh, storage_gas_day::text, storage_stock_kwh, storage_space_kwh,
             linepack_gas_day::text, linepack_opening, linepack_predicted_close, balancing_notice
      from gas_daily`,
  ]);
  const entries = reading
    ? await sql<{ entry_id: string; mcm_per_day: number }[]>`
        select entry_id, mcm_per_day from gas_entry_flow where measured_at = ${reading.measured_at}`
    : [];

  return {
    flows: reading
      ? {
          measuredAt: reading.measured_at.toISOString(),
          supplyMcmPerDay: reading.supply,
          demandMcmPerDay: reading.demand,
          linepackMcm: reading.linepack,
          // An entry point since dropped from the reference list is left out.
          entries: entries.flatMap((row) => {
            const point = entryPointById.get(row.entry_id);
            return point
              ? [{ id: point.id, label: point.label, group: point.group, lon: point.lon, lat: point.lat, mcmPerDay: row.mcm_per_day }]
              : [];
          }),
          demand: {
            local: reading.local,
            powerStations: reading.power_stations,
            industry: reading.industry,
            storage: reading.storage,
            exports: reading.exports,
          },
          exportRoutes:
            reading.export_ireland !== null && reading.export_belgium !== null && reading.export_netherlands !== null
              ? { ireland: reading.export_ireland, belgium: reading.export_belgium, netherlands: reading.export_netherlands }
              : null,
        }
      : null,
    price:
      daily?.price_gas_day && daily.price_pence_per_kwh !== null
        ? { gasDay: daily.price_gas_day, pencePerKwh: daily.price_pence_per_kwh }
        : null,
    storage:
      daily?.storage_gas_day && daily.storage_stock_kwh !== null && daily.storage_space_kwh !== null
        ? { gasDay: daily.storage_gas_day, stockKwh: daily.storage_stock_kwh, spaceKwh: daily.storage_space_kwh }
        : null,
    linepack:
      daily?.linepack_gas_day && daily.linepack_opening !== null
        ? { gasDay: daily.linepack_gas_day, openingMcm: daily.linepack_opening, predictedClosingMcm: daily.linepack_predicted_close }
        : null,
    balancingNotice: daily?.balancing_notice ?? null,
  };
}

export async function gasHistory(sql: Sql, hours: number): Promise<GasHistory> {
  const bounded = Math.min(Math.max(hours, 1), HISTORY_MAX_HOURS);
  const [readings, entries] = await Promise.all([
    sql<{ measured_at: Date; supply: number; demand: number; linepack: number }[]>`
      select measured_at, supply, demand, linepack from gas_flow_reading
      where measured_at > now() - make_interval(hours => ${bounded}) order by measured_at`,
    sql<{ measured_at: Date; entry_id: string; mcm_per_day: number }[]>`
      select measured_at, entry_id, mcm_per_day from gas_entry_flow
      where measured_at > now() - make_interval(hours => ${bounded})`,
  ]);
  const groups = new Map<number, Record<string, number>>();
  for (const row of entries) {
    const group = entryPointById.get(row.entry_id)?.group;
    if (!group) continue;
    const at = row.measured_at.getTime();
    const totals = groups.get(at) ?? {};
    totals[group] = (totals[group] ?? 0) + row.mcm_per_day;
    groups.set(at, totals);
  }
  return {
    hours: bounded,
    points: readings.map((row) => ({
      measuredAt: row.measured_at.toISOString(),
      supplyMcmPerDay: row.supply,
      demandMcmPerDay: row.demand,
      linepackMcm: row.linepack,
      groups: groups.get(row.measured_at.getTime()) ?? {},
    })),
  };
}

/** A list of warnings older than this may no longer be true. */
const FLOODS_MAX_AGE_MS = 2 * 60 * 60 * 1000;
/** A station that has not reported for this long says nothing about now. */
const RIVER_MAX_AGE_HOURS = 24;
/** No river falls this far below, or rises this far above, the range it usually keeps to. */
const RIVER_IMPLAUSIBLE_BELOW_M = 3;
const RIVER_IMPLAUSIBLE_ABOVE_M = 10;
const floodSeveritySchema = z.enum(FLOOD_SEVERITIES);

export async function waterLatest(sql: Sql): Promise<WaterLatest> {
  const [[report], warnings, rivers, [rain]] = await Promise.all([
    sql<{ observed_at: Date }[]>`select observed_at from flood_report`,
    sql<
      {
        id: string;
        severity: string;
        area: string;
        county: string | null;
        river_or_sea: string | null;
        raised_at: Date | null;
        lon: number | null;
        lat: number | null;
      }[]
    >`select * from flood_warning`,
    sql<
      {
        id: string;
        name: string;
        river: string | null;
        lon: number;
        lat: number;
        typical_low: number;
        typical_high: number;
        level: number;
        measured_at: Date;
      }[]
    >`
      select s.id, s.name, s.river, s.lon, s.lat, s.typical_low, s.typical_high, l.level, l.measured_at
      from river_level l join river_station s on s.id = l.station_id
      where l.measured_at > now() - make_interval(hours => ${RIVER_MAX_AGE_HOURS})
        -- A reading this far outside the range means the station's scale has changed, not the river.
        and l.level between s.typical_low - ${RIVER_IMPLAUSIBLE_BELOW_M} and s.typical_high + ${RIVER_IMPLAUSIBLE_ABOVE_M}`,
    sql<{ measured_at: Date; gauges: number; raining: number; mean_mm: number; max_mm: number }[]>`
      select * from rainfall_reading order by measured_at desc limit 1`,
  ]);

  const current = report !== undefined && Date.now() - report.observed_at.getTime() <= FLOODS_MAX_AGE_MS;
  const stateOf = (row: (typeof rivers)[number]): RiverState =>
    row.level > row.typical_high ? "high" : row.level < row.typical_low ? "low" : "normal";
  /** How far above the top of the usual range, as a share of that range, so big and small rivers compare. */
  const excess = (row: (typeof rivers)[number]) => (row.level - row.typical_high) / (row.typical_high - row.typical_low);
  const counts = { low: 0, normal: 0, high: 0 };
  for (const row of rivers) counts[stateOf(row)]++;

  return {
    floods: {
      observedAt: report?.observed_at.toISOString() ?? null,
      current,
      // Warnings that may have been lifted since are not shown as if in force.
      warnings: (current ? warnings : [])
        .map((row) => ({
          id: row.id,
          severity: floodSeveritySchema.parse(row.severity),
          area: row.area,
          county: row.county,
          riverOrSea: row.river_or_sea,
          raisedAt: row.raised_at?.toISOString() ?? null,
          position: row.lon !== null && row.lat !== null ? { lon: row.lon, lat: row.lat } : null,
        }))
        .sort(
          (a, b) =>
            FLOOD_SEVERITIES.indexOf(a.severity) - FLOOD_SEVERITIES.indexOf(b.severity) ||
            (b.raisedAt ?? "").localeCompare(a.raisedAt ?? ""),
        ),
    },
    rivers: {
      measuredAt: rivers.length ? new Date(Math.max(...rivers.map((row) => row.measured_at.getTime()))).toISOString() : null,
      counts,
      notable: rivers
        .filter((row) => stateOf(row) !== "normal")
        .sort((a, b) => excess(b) - excess(a))
        .map((row) => ({
          id: row.id,
          name: row.name,
          river: row.river,
          lon: row.lon,
          lat: row.lat,
          level: row.level,
          typicalLow: row.typical_low,
          typicalHigh: row.typical_high,
          state: stateOf(row),
          measuredAt: row.measured_at.toISOString(),
        })),
      normal: rivers
        .filter((row) => stateOf(row) === "normal")
        .map((row): [number, number] => [Math.round(row.lon * 1000) / 1000, Math.round(row.lat * 1000) / 1000]),
    },
    rain: rain
      ? { measuredAt: rain.measured_at.toISOString(), gauges: rain.gauges, raining: rain.raining, meanMm: rain.mean_mm, maxMm: rain.max_mm }
      : null,
  };
}

export async function rainHistory(sql: Sql, hours: number): Promise<RainHistory> {
  const bounded = Math.min(Math.max(hours, 1), HISTORY_MAX_HOURS);
  const rows = await sql<{ measured_at: Date; gauges: number; raining: number; mean_mm: number }[]>`
    select measured_at, gauges, raining, mean_mm from rainfall_reading
    where measured_at > now() - make_interval(hours => ${bounded}) order by measured_at`;
  return {
    hours: bounded,
    points: rows.map((row) => ({ measuredAt: row.measured_at.toISOString(), gauges: row.gauges, raining: row.raining, meanMm: row.mean_mm })),
  };
}

/** Weather older than this is no longer "now". */
const WEATHER_MAX_AGE_HOURS = 3;
const WEATHER_WARNINGS_MAX_AGE_MS = 2 * 60 * 60 * 1000;
const weatherLevelSchema = z.enum(WEATHER_WARNING_LEVELS);

export async function weatherLatest(sql: Sql): Promise<WeatherLatest> {
  const [places, [report], warnings] = await Promise.all([
    sql<
      {
        place_id: string;
        name: string;
        lon: number;
        lat: number;
        temperature_c: number;
        wind_mph: number;
        gust_mph: number | null;
        rain_mm: number;
        code: number;
        measured_at: Date;
      }[]
    >`
      select * from weather_reading
      where measured_at = (select max(measured_at) from weather_reading)
        and measured_at > now() - make_interval(hours => ${WEATHER_MAX_AGE_HOURS})
      order by lat desc`,
    sql<{ observed_at: Date }[]>`select observed_at from weather_warning_report`,
    sql<{ id: string; level: string; title: string; detail: string | null; link: string | null }[]>`select * from weather_warning`,
  ]);
  const current = report !== undefined && Date.now() - report.observed_at.getTime() <= WEATHER_WARNINGS_MAX_AGE_MS;
  return {
    measuredAt: places[0]?.measured_at.toISOString() ?? null,
    places: places.map((row) => ({
      id: row.place_id,
      name: row.name,
      lon: row.lon,
      lat: row.lat,
      temperatureC: row.temperature_c,
      windMph: row.wind_mph,
      gustMph: row.gust_mph,
      rainMm: row.rain_mm,
      code: row.code,
    })),
    warnings: {
      observedAt: report?.observed_at.toISOString() ?? null,
      current,
      items: (current ? warnings : [])
        .map((row) => ({ ...row, level: weatherLevelSchema.parse(row.level) }))
        .sort((a, b) => WEATHER_WARNING_LEVELS.indexOf(b.level) - WEATHER_WARNING_LEVELS.indexOf(a.level)),
    },
  };
}

/** A country's figures older than this are no longer worth calling current. */
const EUROPE_GENERATION_MAX_AGE_HOURS = 12;
/** Prices are set a day ahead by the hour or quarter-hour; one older than this has been superseded. */
const EUROPE_PRICE_MAX_AGE_HOURS = 3;

/** Flows are an hour or two behind and borders report unevenly; older than this is not "now". */
const EUROPE_FLOW_MAX_AGE_HOURS = 6;
const EUROPE_CODES = [...EUROPE_COUNTRIES.map((country) => country.code), BRITAIN.code];

export async function europeLatest(sql: Sql): Promise<EuropeLatest> {
  const [generation, prices, flows] = await Promise.all([
    sql<({ country: string; measured_at: Date; net_import: number | null } & Record<(typeof EUROPE_SOURCES)[number], number>)[]>`
      select distinct on (country) * from europe_generation
      where measured_at > now() - make_interval(hours => ${EUROPE_GENERATION_MAX_AGE_HOURS})
      order by country, measured_at desc`,
    sql<{ country: string; period_start: Date; eur_per_mwh: number }[]>`
      select distinct on (country) country, period_start, eur_per_mwh from europe_price
      where period_start > now() - make_interval(hours => ${EUROPE_PRICE_MAX_AGE_HOURS}) and period_start <= now()
      order by country, period_start desc`,
    // Each border is recorded from both sides; keep whichever side spoke last.
    sql<{ country: string; neighbour: string; measured_at: Date; import_mw: number }[]>`
      select distinct on (least(country, neighbour), greatest(country, neighbour)) country, neighbour, measured_at, import_mw
      from europe_flow
      where measured_at > now() - make_interval(hours => ${EUROPE_FLOW_MAX_AGE_HOURS})
        and country in ${sql(EUROPE_CODES)} and neighbour in ${sql(EUROPE_CODES)}
      order by least(country, neighbour), greatest(country, neighbour), measured_at desc`,
  ]);
  const generationOf = new Map(generation.map((row) => [row.country, row]));
  const priceOf = new Map(prices.map((row) => [row.country, row]));
  return {
    countries: EUROPE_COUNTRIES.map((country) => {
      const reading = generationOf.get(country.code);
      const price = priceOf.get(country.code);
      return {
        code: country.code,
        name: country.name,
        generation: reading
          ? {
              measuredAt: reading.measured_at.toISOString(),
              sources: Object.fromEntries(EUROPE_SOURCES.map((source) => [source, reading[source]])) as Record<
                (typeof EUROPE_SOURCES)[number],
                number
              >,
              netImportMw: reading.net_import,
            }
          : null,
        price: price
          ? { periodStart: price.period_start.toISOString(), eurPerMwh: price.eur_per_mwh, zoneNote: country.zoneNote ?? null }
          : null,
      };
    }),
    flows: flows.map((row) => ({
      from: row.import_mw >= 0 ? row.neighbour : row.country,
      to: row.import_mw >= 0 ? row.country : row.neighbour,
      mw: Math.abs(row.import_mw),
      measuredAt: row.measured_at.toISOString(),
    })),
  };
}
