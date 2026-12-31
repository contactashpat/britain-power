import { frequencyUpdated, stationsUpdated } from "@britain-power/events";
import { STATIONS, type Station } from "@britain-power/stations";
import { describe, expect, it } from "vitest";
import { toSamples } from "./frequency.ts";
import { instructedLevels, toStationOutput, type InstructionSegment, type PlanSegment } from "./stations.ts";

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
    expect(output).toEqual({ measuredAt: at("12:10").toISOString(), stations: [{ id: "alpha", mw: 500, turnedDownMw: 0 }] });
    stationsUpdated.schema.shape.data.parse(output);
  });

  it("counts a unit with no plan as zero, but leaves out a station with none at all", () => {
    const output = toStationOutput([segment("A-1", "12:00", "12:30", 300, 300)], at("12:10"), stations);
    expect(output?.stations).toEqual([{ id: "alpha", mw: 300, turnedDownMw: 0 }]);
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

describe("instructions from the control room", () => {
  const stations = [station("alpha", ["A-1", "A-2"]), station("beta", ["B-1"])];
  const told = (unit: string, number: number, issued: string, from: string, to: string, levelFrom: number, levelTo: number): InstructionSegment => ({
    ...segment(unit, from, to, levelFrom, levelTo),
    acceptanceNumber: number,
    acceptanceTime: at(issued).toISOString(),
  });
  const plans = [segment("A-1", "12:00", "12:30", 400, 400), segment("A-2", "12:00", "12:30", 100, 100), segment("B-1", "12:00", "12:30", 200, 200)];

  it("replace the plan, and say how far a station was turned down", () => {
    const output = toStationOutput(plans, at("12:10"), stations, [told("A-1", 1, "11:50", "12:00", "12:30", 150, 150)]);
    expect(output?.stations).toEqual([
      { id: "alpha", mw: 250, turnedDownMw: 250 },
      { id: "beta", mw: 200, turnedDownMw: 0 },
    ]);
    stationsUpdated.schema.shape.data.parse(output);
  });

  it("do not count a station told to make more as turned down", () => {
    const output = toStationOutput(plans, at("12:10"), stations, [told("B-1", 1, "11:50", "12:00", "12:30", 350, 350)]);
    expect(output?.stations[1]).toEqual({ id: "beta", mw: 350, turnedDownMw: 0 });
  });

  it("give way to a newer one from the moment it starts", () => {
    // The first ends by climbing back to the plan; the second, issued later, holds the unit at zero instead.
    const first = [told("A-1", 1, "11:20", "11:35", "12:05", 0, 0), told("A-1", 1, "11:20", "12:05", "12:07", 0, 400)];
    const second = told("A-1", 2, "11:50", "12:05", "12:35", 0, 0);
    expect(instructedLevels([...first, second], at("12:06")).get("A-1")).toBe(0);
    expect(instructedLevels(first, at("12:06")).get("A-1")).toBe(200);
  });

  it("leave a unit on its plan once its newest has run out, or before it starts", () => {
    const older = told("A-1", 1, "11:00", "11:30", "12:30", 0, 0);
    const newer = told("A-1", 2, "11:40", "11:45", "12:00", 50, 50);
    expect(instructedLevels([older, newer], at("12:10")).has("A-1")).toBe(false);
    expect(instructedLevels([told("A-1", 3, "12:00", "12:20", "12:30", 0, 0)], at("12:10")).has("A-1")).toBe(false);
  });

  it("takes the later segment where two meet", () => {
    const joined = [told("A-1", 1, "11:50", "12:00", "12:10", 400, 100), told("A-1", 1, "11:50", "12:10", "12:20", 100, 100)];
    expect(instructedLevels(joined, at("12:10")).get("A-1")).toBe(100);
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
