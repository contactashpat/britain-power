import {
  economyIndicatorUpdated,
  financesIndicatorUpdated,
  healthIndicatorUpdated,
  highlightNoticed,
  europeFlowsUpdated,
  europeGenerationUpdated,
  europePriceUpdated,
  floodsUpdated,
  frequencyUpdated,
  gasDailyUpdated,
  gasFlowsUpdated,
  generationUpdated,
  marketCarbonUpdated,
  marketHouseholdUpdated,
  marketPriceUpdated,
  outagesUpdated,
  parliamentBillsUpdated,
  parliamentBusinessUpdated,
  parliamentDivisionsUpdated,
  parliamentPetitionsUpdated,
  parliamentSeatsUpdated,
  rainfallUpdated,
  riverLevelsUpdated,
  riverStationsUpdated,
  weatherObserved,
  weatherWarningsUpdated,
  solarUpdated,
  stationsUpdated,
} from "@britain-power/events";
import { runService } from "@britain-power/service-kit";
import postgres from "postgres";
import { z } from "zod";
import { migrate } from "./migrate.ts";

const config = z
  .object({
    DATABASE_URL: z.string().default("postgres://power:power@localhost:5432/power"),
  })
  .parse(process.env);

// Timescale prints a notice per statement; they are not useful in the log.
const sql = postgres(config.DATABASE_URL, { onnotice: () => {} });

await runService("recorder", async (ctx) => {
  const applied = await migrate(sql);
  ctx.log("database ready", { migrationsApplied: applied });

  // Events arrive at least once, so the same one can be delivered twice.
  // Every write below is an upsert on the fact's own key, which makes a
  // second delivery a harmless overwrite.
  await Promise.all([
    ctx.consume(generationUpdated, async ({ data }) => {
      const fuels = data.fuels.map((f) => ({ measured_at: data.measuredAt, fuel: f.fuel, mw: f.mw }));
      const links = data.interconnectors.map((l) => ({
        measured_at: data.measuredAt,
        interconnector: l.id,
        mw: l.mw,
      }));
      await sql.begin(async (tx) => {
        await tx`
          insert into generation_reading ${tx(fuels)}
          on conflict (measured_at, fuel) do update set mw = excluded.mw`;
        if (links.length > 0) {
          await tx`
            insert into interconnector_reading ${tx(links)}
            on conflict (measured_at, interconnector) do update set mw = excluded.mw`;
        }
      });
    }),

    ctx.consume(marketPriceUpdated, async ({ data }) => {
      await sql`
        insert into price_reading (period_start, gbp_per_mwh, volume_mwh)
        values (${data.periodStart}, ${data.gbpPerMwh}, ${data.volumeMwh})
        on conflict (period_start) do update
        set gbp_per_mwh = excluded.gbp_per_mwh, volume_mwh = excluded.volume_mwh`;
    }),

    ctx.consume(marketCarbonUpdated, async ({ data }) => {
      // A redelivered forecast must not erase a measured figure that arrived
      // after it, so an existing actual is kept when the incoming one is null.
      await sql`
        insert into carbon_reading (period_start, forecast_grams_per_kwh, actual_grams_per_kwh, rating)
        values (${data.periodStart}, ${data.forecastGramsPerKwh}, ${data.actualGramsPerKwh}, ${data.rating})
        on conflict (period_start) do update
        set forecast_grams_per_kwh = excluded.forecast_grams_per_kwh,
            actual_grams_per_kwh = coalesce(excluded.actual_grams_per_kwh, carbon_reading.actual_grams_per_kwh),
            rating = case when excluded.actual_grams_per_kwh is null and carbon_reading.actual_grams_per_kwh is not null
                          then carbon_reading.rating else excluded.rating end`;
    }),

    ctx.consume(solarUpdated, async ({ data }) => {
      await sql`
        insert into solar_reading (period_start, mw) values (${data.periodStart}, ${data.mw})
        on conflict (period_start) do update set mw = excluded.mw`;
    }),

    ctx.consume(stationsUpdated, async ({ data }) => {
      const rows = data.stations.map((s) => ({ station_id: s.id, measured_at: data.measuredAt, mw: s.mw, turned_down_mw: s.turnedDownMw }));
      // Only the newest plan is kept, so an older event arriving late changes nothing.
      await sql`
        insert into station_output ${sql(rows)}
        on conflict (station_id) do update set measured_at = excluded.measured_at, mw = excluded.mw, turned_down_mw = excluded.turned_down_mw
        where excluded.measured_at >= station_output.measured_at`;
    }),

    ctx.consume(frequencyUpdated, async ({ data }) => {
      const rows = data.samples.map((s) => ({ measured_at: s.measuredAt, hz: s.hz }));
      await sql`
        insert into frequency_reading ${sql(rows)}
        on conflict (measured_at) do update set hz = excluded.hz`;
    }),

    ctx.consume(floodsUpdated, async ({ data }) => {
      const rows = data.warnings.map((w) => ({
        id: w.id,
        severity: w.severity,
        area: w.area,
        county: w.county,
        river_or_sea: w.riverOrSea,
        raised_at: w.raisedAt,
        lon: w.position?.lon ?? null,
        lat: w.position?.lat ?? null,
      }));
      await sql.begin(async (tx) => {
        // The report row is both the lock and the guard, as for power cuts.
        const claimed = await tx`
          insert into flood_report (observed_at) values (${data.observedAt})
          on conflict (only_row) do update set observed_at = excluded.observed_at
          where excluded.observed_at >= flood_report.observed_at
          returning only_row`;
        if (claimed.length === 0) return;
        await tx`delete from flood_warning`;
        if (rows.length > 0) await tx`insert into flood_warning ${tx(rows)}`;
      });
    }),

    ctx.consume(riverStationsUpdated, async ({ data }) => {
      const rows = data.stations.map((s) => ({
        id: s.id,
        name: s.name,
        river: s.river,
        lon: s.lon,
        lat: s.lat,
        typical_low: s.typicalLow,
        typical_high: s.typicalHigh,
      }));
      await sql`
        insert into river_station ${sql(rows)}
        on conflict (id) do update set
          name = excluded.name, river = excluded.river, lon = excluded.lon, lat = excluded.lat,
          typical_low = excluded.typical_low, typical_high = excluded.typical_high`;
    }),

    ctx.consume(riverLevelsUpdated, async ({ data }) => {
      const rows = data.readings.map((r) => ({ station_id: r.id, level: r.level, measured_at: r.measuredAt }));
      // Only the newest reading is kept, so an older event arriving late changes nothing.
      await sql`
        insert into river_level ${sql(rows)}
        on conflict (station_id) do update set level = excluded.level, measured_at = excluded.measured_at
        where excluded.measured_at >= river_level.measured_at`;
    }),

    ctx.consume(rainfallUpdated, async ({ data }) => {
      const row = { measured_at: data.measuredAt, gauges: data.gauges, raining: data.raining, mean_mm: data.meanMm, max_mm: data.maxMm };
      await sql`
        insert into rainfall_reading ${sql(row)}
        on conflict (measured_at) do update set
          gauges = excluded.gauges, raining = excluded.raining, mean_mm = excluded.mean_mm, max_mm = excluded.max_mm`;
    }),

    ctx.consume(europeGenerationUpdated, async ({ data }) => {
      const row = { country: data.country, measured_at: data.measuredAt, ...data.sources, net_import: data.netImportMw };
      await sql`
        insert into europe_generation ${sql(row)}
        on conflict (country, measured_at) do update set
          nuclear = excluded.nuclear, wind = excluded.wind, solar = excluded.solar, hydro = excluded.hydro,
          biomass = excluded.biomass, gas = excluded.gas, coal = excluded.coal, oil = excluded.oil,
          other = excluded.other, net_import = excluded.net_import`;
    }),

    ctx.consume(europeFlowsUpdated, async ({ data }) => {
      if (data.flows.length === 0) return;
      const rows = data.flows.map((flow) => ({
        country: data.country,
        neighbour: flow.neighbour,
        measured_at: flow.measuredAt,
        import_mw: flow.importMw,
      }));
      await sql`
        insert into europe_flow ${sql(rows)}
        on conflict (country, neighbour, measured_at) do update set import_mw = excluded.import_mw`;
    }),

    ctx.consume(parliamentSeatsUpdated, async ({ data }) => {
      const rows = data.parties.map((party) => ({
        as_of: data.asOf,
        party_id: party.id,
        name: party.name,
        abbreviation: party.abbreviation,
        colour: party.colour,
        seats: party.seats,
        role: party.role,
      }));
      // The day's set is replaced whole, so a party that has lost its last seat goes too.
      await sql.begin(async (tx) => {
        await tx`delete from parliament_seats where as_of = ${data.asOf}`;
        await tx`insert into parliament_seats ${tx(rows)}`;
      });
    }),

    ctx.consume(parliamentDivisionsUpdated, async ({ data }) => {
      const rows = data.divisions.map((d) => ({ id: d.id, held_at: d.heldAt, title: d.title, ayes: d.ayes, noes: d.noes }));
      await sql`
        insert into parliament_division ${sql(rows)}
        on conflict (id) do update set
          held_at = excluded.held_at, title = excluded.title, ayes = excluded.ayes, noes = excluded.noes`;
    }),

    ctx.consume(parliamentBillsUpdated, async ({ data }) => {
      const rows = data.bills.map((bill) => ({
        id: bill.id,
        title: bill.title,
        current_house: bill.currentHouse,
        originating_house: bill.originatingHouse,
        stage: bill.stage,
        is_act: bill.isAct,
        updated_at: bill.updatedAt,
        next_sitting: bill.nextSitting,
      }));
      // An older report arriving late must not undo a newer one.
      await sql`
        insert into parliament_bill ${sql(rows)}
        on conflict (id) do update set
          title = excluded.title, current_house = excluded.current_house, originating_house = excluded.originating_house,
          stage = excluded.stage, is_act = excluded.is_act, updated_at = excluded.updated_at, next_sitting = excluded.next_sitting
        where excluded.updated_at >= parliament_bill.updated_at`;
    }),

    ctx.consume(parliamentPetitionsUpdated, async ({ data }) => {
      const rows = data.petitions.map((petition) => ({
        id: petition.id,
        action: petition.action,
        signatures: petition.signatures,
        closes_on: petition.closesOn,
        government_responded: petition.governmentResponded,
        debate_on: petition.debateOn,
      }));
      await sql.begin(async (tx) => {
        const claimed = await tx`
          insert into parliament_report (list, observed_at) values ('petitions', ${data.observedAt})
          on conflict (list) do update set observed_at = excluded.observed_at
          where excluded.observed_at >= parliament_report.observed_at
          returning list`;
        if (claimed.length === 0) return;
        await tx`delete from parliament_petition`;
        if (rows.length > 0) await tx`insert into parliament_petition ${tx(rows)} on conflict (id) do nothing`;
      });
    }),

    ctx.consume(parliamentBusinessUpdated, async ({ data }) => {
      const rows = data.items.map((item) => ({
        id: item.id,
        date: item.date,
        start_time: item.startTime,
        place: item.place,
        kind: item.kind,
        title: item.title,
        sort_order: item.order,
      }));
      await sql.begin(async (tx) => {
        const claimed = await tx`
          insert into parliament_report (list, observed_at) values ('business', ${data.observedAt})
          on conflict (list) do update set observed_at = excluded.observed_at
          where excluded.observed_at >= parliament_report.observed_at
          returning list`;
        if (claimed.length === 0) return;
        await tx`delete from parliament_business`;
        if (rows.length > 0) await tx`insert into parliament_business ${tx(rows)} on conflict (id) do nothing`;
      });
    }),

    ctx.consume(economyIndicatorUpdated, async ({ data }) => {
      const about = {
        country: data.country,
        indicator: data.indicator,
        frequency: data.frequency,
        released_on: data.releasedOn,
        next_release_on: data.nextReleaseOn,
      };
      const rows = data.points.map((point) => ({ country: data.country, indicator: data.indicator, period: point.period, value: point.value }));
      await sql.begin(async (tx) => {
        await tx`
          insert into economy_indicator ${tx(about)}
          on conflict (country, indicator) do update set
            frequency = excluded.frequency, released_on = excluded.released_on, next_release_on = excluded.next_release_on`;
        // In batches: one statement can carry only so many values.
        for (let start = 0; start < rows.length; start += 5000) {
          await tx`
            insert into economy_point ${tx(rows.slice(start, start + 5000))}
            on conflict (country, indicator, period) do update set value = excluded.value`;
        }
      });
    }),

    ctx.consume(financesIndicatorUpdated, async ({ data }) => {
      const about = { indicator: data.indicator, released_on: data.releasedOn, next_release_on: data.nextReleaseOn };
      const rows = data.points.map((point) => ({ indicator: data.indicator, period: point.period, value: point.value }));
      await sql.begin(async (tx) => {
        await tx`
          insert into finances_indicator ${tx(about)}
          on conflict (indicator) do update set released_on = excluded.released_on, next_release_on = excluded.next_release_on`;
        for (let start = 0; start < rows.length; start += 5000) {
          await tx`
            insert into finances_point ${tx(rows.slice(start, start + 5000))}
            on conflict (indicator, period) do update set value = excluded.value`;
        }
      });
    }),

    ctx.consume(healthIndicatorUpdated, async ({ data }) => {
      const rows = data.points.map((point) => ({ indicator: data.indicator, period: point.period, value: point.value }));
      await sql.begin(async (tx) => {
        await tx`
          insert into health_indicator ${tx({ indicator: data.indicator, frequency: data.frequency })}
          on conflict (indicator) do update set frequency = excluded.frequency`;
        for (let start = 0; start < rows.length; start += 5000) {
          await tx`
            insert into health_point ${tx(rows.slice(start, start + 5000))}
            on conflict (indicator, period) do update set value = excluded.value`;
        }
      });
    }),

    ctx.consume(highlightNoticed, async ({ data, time }) => {
      const row = {
        id: data.id,
        system: data.system,
        country: data.country,
        indicator: data.indicator,
        frequency: data.frequency,
        kind: data.kind,
        period: data.period,
        value: data.value,
        compared_period: data.comparedWith?.period ?? null,
        compared_value: data.comparedWith?.value ?? null,
        history_from: data.historyFrom,
        noticed_at: time,
      };
      // When it was first noticed is kept: a later account of the same fact is not fresh news.
      await sql`
        insert into highlight ${sql(row)}
        on conflict (id) do update set
          period = excluded.period, value = excluded.value, frequency = excluded.frequency,
          compared_period = excluded.compared_period, compared_value = excluded.compared_value,
          history_from = excluded.history_from`;
    }),

    ctx.consume(europePriceUpdated, async ({ data }) => {
      const row = { country: data.country, period_start: data.periodStart, zone: data.zone, eur_per_mwh: data.eurPerMwh };
      await sql`
        insert into europe_price ${sql(row)}
        on conflict (country, period_start) do update set zone = excluded.zone, eur_per_mwh = excluded.eur_per_mwh`;
    }),

    ctx.consume(weatherObserved, async ({ data }) => {
      const rows = data.places.map((p) => ({
        measured_at: data.measuredAt,
        place_id: p.id,
        name: p.name,
        lon: p.lon,
        lat: p.lat,
        temperature_c: p.temperatureC,
        wind_mph: p.windMph,
        gust_mph: p.gustMph,
        rain_mm: p.rainMm,
        code: p.code,
      }));
      await sql`
        insert into weather_reading ${sql(rows)}
        on conflict (place_id, measured_at) do update set
          name = excluded.name, lon = excluded.lon, lat = excluded.lat, temperature_c = excluded.temperature_c,
          wind_mph = excluded.wind_mph, gust_mph = excluded.gust_mph, rain_mm = excluded.rain_mm, code = excluded.code`;
    }),

    ctx.consume(weatherWarningsUpdated, async ({ data }) => {
      await sql.begin(async (tx) => {
        const claimed = await tx`
          insert into weather_warning_report (observed_at) values (${data.observedAt})
          on conflict (only_row) do update set observed_at = excluded.observed_at
          where excluded.observed_at >= weather_warning_report.observed_at
          returning only_row`;
        if (claimed.length === 0) return;
        await tx`delete from weather_warning`;
        if (data.warnings.length > 0) await tx`insert into weather_warning ${tx(data.warnings)} on conflict (id) do nothing`;
      });
    }),

    ctx.consume(gasFlowsUpdated, async ({ data }) => {
      const reading = {
        measured_at: data.measuredAt,
        supply: data.supplyMcmPerDay,
        demand: data.demandMcmPerDay,
        linepack: data.linepackMcm,
        local: data.demand.local,
        power_stations: data.demand.powerStations,
        industry: data.demand.industry,
        storage: data.demand.storage,
        exports: data.demand.exports,
        export_ireland: data.exportRoutes?.ireland ?? null,
        export_belgium: data.exportRoutes?.belgium ?? null,
        export_netherlands: data.exportRoutes?.netherlands ?? null,
      };
      const entries = data.entries.map((e) => ({ measured_at: data.measuredAt, entry_id: e.id, mcm_per_day: e.mcmPerDay }));
      await sql.begin(async (tx) => {
        await tx`
          insert into gas_flow_reading ${tx(reading)}
          on conflict (measured_at) do update set
            supply = excluded.supply, demand = excluded.demand, linepack = excluded.linepack,
            local = excluded.local, power_stations = excluded.power_stations, industry = excluded.industry,
            storage = excluded.storage, exports = excluded.exports,
            export_ireland = excluded.export_ireland, export_belgium = excluded.export_belgium,
            export_netherlands = excluded.export_netherlands`;
        await tx`
          insert into gas_entry_flow ${tx(entries)}
          on conflict (measured_at, entry_id) do update set mcm_per_day = excluded.mcm_per_day`;
      });
    }),

    ctx.consume(gasDailyUpdated, async ({ data }) => {
      const row = {
        observed_at: data.observedAt,
        price_gas_day: data.price?.gasDay ?? null,
        price_pence_per_kwh: data.price?.pencePerKwh ?? null,
        storage_gas_day: data.storage?.gasDay ?? null,
        storage_stock_kwh: data.storage?.stockKwh ?? null,
        storage_space_kwh: data.storage?.spaceKwh ?? null,
        linepack_gas_day: data.linepack?.gasDay ?? null,
        linepack_opening: data.linepack?.openingMcm ?? null,
        linepack_predicted_close: data.linepack?.predictedClosingMcm ?? null,
        balancing_notice: data.balancingNotice,
      };
      // One row, replaced whole; an older event arriving late changes nothing.
      await sql`
        insert into gas_daily ${sql(row)}
        on conflict (only_row) do update set
          observed_at = excluded.observed_at,
          price_gas_day = excluded.price_gas_day, price_pence_per_kwh = excluded.price_pence_per_kwh,
          storage_gas_day = excluded.storage_gas_day, storage_stock_kwh = excluded.storage_stock_kwh,
          storage_space_kwh = excluded.storage_space_kwh,
          linepack_gas_day = excluded.linepack_gas_day, linepack_opening = excluded.linepack_opening,
          linepack_predicted_close = excluded.linepack_predicted_close,
          balancing_notice = excluded.balancing_notice
        where excluded.observed_at >= gas_daily.observed_at`;
    }),

    ctx.consume(outagesUpdated, async ({ data }) => {
      const rows = data.outages.map((o) => ({
        operator: data.operator,
        id: o.id,
        kind: o.kind,
        started_at: o.startedAt,
        estimated_restore_at: o.estimatedRestoreAt,
        customers: o.customers,
        area: o.area,
        lon: o.position?.lon ?? null,
        lat: o.position?.lat ?? null,
      }));
      await sql.begin(async (tx) => {
        // The report row is both the lock and the guard: an older list
        // arriving late must not replace a newer one.
        const claimed = await tx`
          insert into outage_report (operator, observed_at) values (${data.operator}, ${data.observedAt})
          on conflict (operator) do update set observed_at = excluded.observed_at
          where excluded.observed_at >= outage_report.observed_at
          returning operator`;
        if (claimed.length === 0) return;
        await tx`delete from outage where operator = ${data.operator}`;
        if (rows.length > 0) await tx`insert into outage ${tx(rows)}`;
      });
    }),

    ctx.consume(marketHouseholdUpdated, async ({ data }) => {
      await sql`
        insert into household_price_reading (period_start, pence_per_kwh)
        values (${data.periodStart}, ${data.pencePerKwh})
        on conflict (period_start) do update set pence_per_kwh = excluded.pence_per_kwh`;
    }),
  ]);
});

await sql.end({ timeout: 5 });
