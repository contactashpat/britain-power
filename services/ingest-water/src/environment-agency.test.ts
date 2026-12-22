import { floodWarningSchema, rainfallUpdated, riverLevelsUpdated, riverStationsUpdated } from "@britain-power/events";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toLevels, toRainfall, toStations, toWarnings, type EaFlood, type EaReading, type EaStation } from "./environment-agency.ts";

// Real answers from the agency, cut down to a few entries.
const fixture = <T>(name: string) =>
  (JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8")) as { items: T }).items;

describe("toWarnings", () => {
  const floods = fixture<EaFlood[]>("floods");

  it("keeps the warnings in force and drops the lifted ones", () => {
    const warnings = toWarnings(floods, new Map([["031WAF116", { lon: -2.69, lat: 52.11 }]]));
    expect(warnings.length).toBe(floods.filter((flood) => flood.severityLevel <= 3).length);
    expect(warnings.length).toBeLessThan(floods.length);
    for (const warning of warnings) expect(floodWarningSchema.safeParse(warning).success).toBe(true);
    expect(warnings.find((warning) => warning.id === "031WAF116")).toMatchObject({
      severity: "alert",
      area: "River Lugg south of Leominster",
      county: "Herefordshire",
      raisedAt: "2026-12-22T10:47:47.000Z",
      position: { lon: -2.69, lat: 52.11 },
    });
  });

  it("publishes a warning it could not place, without a position", () => {
    expect(toWarnings(floods, new Map()).every((warning) => warning.position === null)).toBe(true);
  });
});

describe("toStations and toLevels", () => {
  const raw = fixture<EaStation[]>("stations");
  const stations = toStations(raw);

  it("keeps river stations that have a position and a usual range", () => {
    expect(stations.length).toBeGreaterThan(0);
    expect(stations.length).toBeLessThanOrEqual(raw.length);
    expect(riverStationsUpdated.schema.shape.data.safeParse({ stations: stations.map((each) => each.station) }).success).toBe(true);
    for (const { station, measure } of stations) {
      expect(station.typicalHigh).toBeGreaterThan(station.typicalLow);
      expect(measure).toContain(`${station.id}-level-stage`);
    }
  });

  it("matches each reading to its station by the series it came from", () => {
    const byMeasure = new Map(stations.map((each) => [each.measure, each.station.id]));
    const readings = toLevels(fixture<EaReading[]>("level-readings"), byMeasure);
    expect(readings.length).toBeGreaterThan(0);
    expect(riverLevelsUpdated.schema.shape.data.safeParse({ observedAt: "2026-12-22T14:00:00.000Z", readings }).success).toBe(true);
    // Readings from other series at the same station (downstream gauges, say) are not river levels.
    expect(new Set(readings.map((reading) => reading.id)).size).toBe(readings.length);
  });

  it("ignores readings that are not a single number", () => {
    const byMeasure = new Map([["A-level-stage", "A"]]);
    const reading = (value: unknown): EaReading => ({ measure: "http://x/id/measures/A-level-stage", dateTime: "2026-12-22T14:00:00Z", value });
    expect(toLevels([reading([1, 2]), reading(null), reading(0.4)], byMeasure)).toEqual([
      { id: "A", level: 0.4, measuredAt: "2026-12-22T14:00:00.000Z" },
    ]);
  });
});

describe("toRainfall", () => {
  const reading = (dateTime: string, value: unknown): EaReading => ({ measure: "m", dateTime, value });

  it("summarises a real set of readings", () => {
    const rainfall = toRainfall(fixture<EaReading[]>("rain-readings"))!;
    expect(rainfallUpdated.schema.shape.data.safeParse(rainfall).success).toBe(true);
    expect(rainfall.raining).toBeLessThanOrEqual(rainfall.gauges);
  });

  it("uses the newest window most gauges have reported for", () => {
    const rainfall = toRainfall([
      reading("2026-12-22T13:45:00Z", 0),
      reading("2026-12-22T13:45:00Z", 0.4),
      reading("2026-12-22T13:45:00Z", 0.2),
      reading("2026-12-22T13:45:00Z", 0),
      // Only one gauge has reported the next window so far.
      reading("2026-12-22T14:00:00Z", 2),
    ]);
    expect(rainfall).toMatchObject({ measuredAt: "2026-12-22T13:45:00.000Z", gauges: 4, raining: 2, maxMm: 0.4 });
    expect(rainfall!.meanMm).toBeCloseTo(0.15, 6);
  });

  it("drops faulty gauges and copes with nothing", () => {
    expect(toRainfall([reading("2026-12-22T13:45:00Z", 900), reading("2026-12-22T13:45:00Z", 1)])?.maxMm).toBe(1);
    expect(toRainfall([])).toBeNull();
  });
});
