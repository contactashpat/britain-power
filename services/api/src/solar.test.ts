import { describe, expect, it } from "vitest";
import { solarAt, type SolarReading } from "./solar.ts";

const at = (clock: string) => Date.parse(`2026-06-01T${clock}:00Z`);
const reading = (clock: string, mw: number): SolarReading => ({ periodStart: new Date(at(clock)), mw });

describe("solarAt", () => {
  const readings = [reading("12:00", 8000), reading("12:30", 9000)];

  it("gives a period's average at the middle of the period", () => {
    expect(solarAt(readings, at("12:15"))).toBe(8000);
    expect(solarAt(readings, at("12:45"))).toBe(9000);
  });

  it("interpolates between two estimates", () => {
    expect(solarAt(readings, at("12:30"))).toBe(8500);
  });

  it("holds the newest estimate while the feed catches up", () => {
    expect(solarAt(readings, at("13:40"))).toBe(9000);
  });

  it("is unknown once the newest estimate is too old", () => {
    expect(solarAt(readings, at("14:30"))).toBeNull();
  });

  it("covers the first half of the first period, and nothing earlier", () => {
    expect(solarAt(readings, at("12:05"))).toBe(8000);
    expect(solarAt(readings, at("11:00"))).toBeNull();
  });

  it("does not interpolate across a gap in the feed", () => {
    const gappy = [reading("06:00", 1000), reading("12:00", 8000)];
    expect(solarAt(gappy, at("07:00"))).toBe(1000);
    expect(solarAt(gappy, at("09:00"))).toBeNull();
  });

  it("is unknown with no estimates", () => {
    expect(solarAt([], at("12:00"))).toBeNull();
  });
});
