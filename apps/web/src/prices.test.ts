import { describe, expect, it } from "vitest";
import { priceHistory } from "./prices";

const period = (clock: string) => `2026-12-18T${clock}:00.000Z`;

describe("priceHistory", () => {
  it("puts both prices in pence per kWh, on the periods they share", () => {
    const { times, series } = priceHistory({
      hours: 24,
      carbon: [],
      prices: [
        { periodStart: period("12:00"), gbpPerMwh: 80 },
        { periodStart: period("12:30"), gbpPerMwh: 90 },
      ],
      household: [
        { periodStart: period("12:30"), pencePerKwh: 25 },
        { periodStart: period("13:00"), pencePerKwh: 26 },
      ],
    });
    expect(times).toEqual([Date.parse(period("12:30"))]);
    expect(series.map((s) => [s.key, s.values])).toEqual([
      ["wholesale", [9]],
      ["household", [25]],
    ]);
  });

  it("shows wholesale alone when there are no household prices", () => {
    const { times, series } = priceHistory({
      hours: 24,
      carbon: [],
      prices: [{ periodStart: period("12:00"), gbpPerMwh: 80 }],
      household: [],
    });
    expect(times).toHaveLength(1);
    expect(series.map((s) => s.key)).toEqual(["wholesale"]);
  });
});
