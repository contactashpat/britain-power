import { generationUpdated } from "@britain-power/events";
import { describe, expect, it } from "vitest";
import { toReadings, type FuelInstRow } from "./elexon.ts";
import fixture from "./fixtures/fuelinst.json" with { type: "json" };

const rows = fixture.data as FuelInstRow[];

describe("toReadings", () => {
  const readings = toReadings(rows);

  it("produces one reading per timestamp, oldest first", () => {
    const times = [...new Set(rows.map((row) => row.startTime))].sort();
    expect(readings.map((r) => Date.parse(r.measuredAt))).toEqual(times.map((t) => Date.parse(t)));
  });

  it("produces data that satisfies the event contract", () => {
    for (const reading of readings) {
      expect(() => generationUpdated.schema.shape.data.parse(reading)).not.toThrow();
    }
  });

  it("keeps total output unchanged when merging codes into fuels", () => {
    const last = readings.at(-1)!;
    const sourceRows = rows.filter((row) => Date.parse(row.startTime) === Date.parse(last.measuredAt));
    const sum = (codes: (code: string) => boolean) =>
      sourceRows.filter((row) => codes(row.fuelType)).reduce((total, row) => total + row.generation, 0);

    expect(last.fuels.reduce((total, f) => total + f.mw, 0)).toBe(sum((c) => !c.startsWith("INT")));
    expect(last.interconnectors.reduce((total, l) => total + l.mw, 0)).toBe(sum((c) => c.startsWith("INT")));
    expect(last.fuels.find((f) => f.fuel === "gas")?.mw).toBe(sum((c) => c === "CCGT" || c === "OCGT"));
  });

  it("counts an unrecognised code as other and reports it", () => {
    const unknown: string[] = [];
    const [reading] = toReadings(
      [
        { startTime: "2026-01-01T00:00:00Z", fuelType: "OTHER", generation: 10 },
        { startTime: "2026-01-01T00:00:00Z", fuelType: "FUSION", generation: 5 },
        { startTime: "2026-01-01T00:00:00Z", fuelType: "INTNEW", generation: -7 },
      ],
      (code) => unknown.push(code),
    );
    expect(unknown).toEqual(["FUSION"]);
    expect(reading?.fuels).toEqual([{ fuel: "other", mw: 15 }]);
    expect(reading?.interconnectors).toEqual([{ id: "INTNEW", mw: -7 }]);
  });
});
