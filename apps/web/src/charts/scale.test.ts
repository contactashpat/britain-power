import { describe, expect, it } from "vitest";
import { hourTicks, niceTicks } from "./scale";

describe("niceTicks", () => {
  it("uses round steps and ends at the first tick covering the data", () => {
    expect(niceTicks(0, 41_000)).toEqual([0, 20_000, 40_000, 60_000]);
    expect(niceTicks(0, 40_000)).toEqual([0, 10_000, 20_000, 30_000, 40_000]);
    expect(niceTicks(0, 163)).toEqual([0, 50, 100, 150, 200]);
  });

  it("starts below zero when the data does", () => {
    expect(niceTicks(-12, 90)).toEqual([-50, 0, 50, 100]);
  });

  it("copes with a flat series", () => {
    expect(niceTicks(0, 0).length).toBeGreaterThan(1);
  });
});

describe("hourTicks", () => {
  it("picks UK clock hours, which are an hour ahead of UTC in summer", () => {
    const start = Date.parse("2026-07-01T00:30:00Z");
    const end = Date.parse("2026-07-01T12:30:00Z");
    // 05:00, 11:00 UTC are 06:00, 12:00 in London.
    expect(hourTicks(start, end, 6).map((t) => new Date(t).toISOString())).toEqual([
      "2026-07-01T05:00:00.000Z",
      "2026-07-01T11:00:00.000Z",
    ]);
  });
});
