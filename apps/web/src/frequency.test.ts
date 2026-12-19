import { describe, expect, it } from "vitest";
import { agoTicks, describeFrequency, frequencyTicks } from "./frequency";

const points = (...hz: number[]) => hz.map((value, i) => ({ measuredAt: new Date(i * 15_000).toISOString(), hz: value }));

describe("frequencyTicks", () => {
  it("always covers the normal band", () => {
    expect(frequencyTicks(points(49.98, 50.03))).toEqual([49.8, 49.9, 50, 50.1, 50.2]);
  });

  it("widens to include an excursion", () => {
    const ticks = frequencyTicks(points(49.62, 50.01));
    expect(ticks[0]).toBe(49.6);
    expect(ticks.at(-1)).toBe(50.2);
  });
});

describe("describeFrequency", () => {
  it("calls the normal band balanced and names either side", () => {
    expect(describeFrequency(50.04)).toBe("Balanced");
    expect(describeFrequency(49.7)).toMatch(/^Low/);
    expect(describeFrequency(50.3)).toMatch(/^High/);
  });
});

describe("agoTicks", () => {
  it("counts back in quarter hours from the newest sample", () => {
    const hour = 60 * 60_000;
    expect(agoTicks(0, hour).map((tick) => tick.label)).toEqual([
      "60 min ago",
      "45 min ago",
      "30 min ago",
      "15 min ago",
      "now",
    ]);
  });
});
