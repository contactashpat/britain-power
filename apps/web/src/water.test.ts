import type { RainHistory, WaterLatest } from "@britain-power/api-contract";
import { describe, expect, it } from "vitest";
import { countOf, floodCounts, outsideBy, rainSeries, riverName, type River } from "./water";

const river = (over: Partial<River>): River => ({
  id: "a", name: "Great Bridgford", river: "River Sow", lon: -2, lat: 52, level: 0.74, typicalLow: 0.22, typicalHigh: 0.54,
  state: "high", measuredAt: "2026-12-22T14:00:00.000Z", ...over,
});

describe("water wording", () => {
  it("counts warnings by severity and words the counts", () => {
    const warning = (severity: "severe" | "warning" | "alert"): WaterLatest["floods"]["warnings"][number] => ({
      id: severity, severity, area: "x", county: null, riverOrSea: null, raisedAt: null, position: null,
    });
    const counts = floodCounts([warning("alert"), warning("alert"), warning("warning")]);
    expect(counts).toEqual({ severe: 0, warning: 1, alert: 2 });
    expect(countOf(counts.alert, "alert")).toBe("2 flood alerts");
    expect(countOf(counts.warning, "warning")).toBe("1 flood warning");
    expect(countOf(counts.severe, "severe")).toBe("no severe flood warnings");
  });

  it("measures how far outside its range a river is, either way", () => {
    expect(outsideBy(river({}))).toBeCloseTo(0.2, 6);
    expect(outsideBy(river({ state: "low", level: 0.1 }))).toBeCloseTo(0.12, 6);
  });

  it("names a river with its place, or the place alone", () => {
    expect(riverName(river({}))).toBe("River Sow at Great Bridgford");
    expect(riverName(river({ river: null }))).toBe("Great Bridgford");
  });

  it("turns rain history into the share of gauges catching rain", () => {
    const history: RainHistory = {
      hours: 24,
      points: [
        { measuredAt: "2026-12-22T13:45:00.000Z", gauges: 800, raining: 80, meanMm: 0.1 },
        { measuredAt: "2026-12-22T14:00:00.000Z", gauges: 0, raining: 0, meanMm: 0 },
      ],
    };
    expect(rainSeries(history)).toEqual({ times: [Date.parse("2026-12-22T13:45:00.000Z")], values: [10] });
  });
});
