import { frequencyUpdated, stationsUpdated } from "@britain-power/events";
import { STATIONS, type Station } from "@britain-power/stations";
import { describe, expect, it } from "vitest";
import { toSamples } from "./frequency.ts";
import { toStationOutput, type PlanSegment } from "./stations.ts";

const at = (clock: string) => new Date(`2026-12-18T${clock}:00Z`);
const segment = (unit: string, from: string, to: string, levelFrom: number, levelTo: number): PlanSegment => ({
  nationalGridBmUnit: unit,
  timeFrom: at(from).toISOString(),
  timeTo: at(to).toISOString(),
  levelFrom,
  levelTo,
});
const station = (id: string, units: string[]): Station => ({
  id,
  name: id,
  fuel: "gas",
  capacityMw: 1000,
  lon: 0,
  lat: 52,
  units,
});

describe("toStationOutput", () => {
  const stations = [station("alpha", ["A-1", "A-2"]), station("beta", ["B-1"])];

  it("adds up a station's units and follows a ramp between two levels", () => {
    const output = toStationOutput(
      [segment("A-1", "12:00", "12:30", 400, 400), segment("A-2", "12:00", "12:20", 0, 200)],
      at("12:10"),
      stations,
    );
    expect(output).toEqual({ measuredAt: at("12:10").toISOString(), stations: [{ id: "alpha", mw: 500 }] });
    stationsUpdated.schema.shape.data.parse(output);
  });

  it("counts a unit with no plan as zero, but leaves out a station with none at all", () => {
    const output = toStationOutput([segment("A-1", "12:00", "12:30", 300, 300)], at("12:10"), stations);
    expect(output?.stations).toEqual([{ id: "alpha", mw: 300 }]);
  });

  it("ignores segments that do not cover the moment", () => {
    expect(toStationOutput([segment("B-1", "11:00", "11:30", 500, 500)], at("12:10"), stations)).toBeNull();
  });

  it("knows every station's units, each claimed once", () => {
    const units = STATIONS.flatMap((s) => s.units);
    expect(STATIONS.every((s) => s.units.length > 0)).toBe(true);
    expect(new Set(units).size).toBe(units.length);
  });
});

describe("toSamples", () => {
  it("orders samples oldest first and drops gaps reported as zero", () => {
    const samples = toSamples([
      { measurementTime: "2026-12-18T12:00:30Z", frequency: 50.02 },
      { measurementTime: "2026-12-18T12:00:15Z", frequency: 0 },
      { measurementTime: "2026-12-18T12:00:00Z", frequency: 49.98 },
    ]);
    expect(samples.map((s) => s.hz)).toEqual([49.98, 50.02]);
    frequencyUpdated.schema.shape.data.parse({ samples });
  });
});
