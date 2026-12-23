import { gasDailyUpdated, gasFlowsUpdated } from "@britain-power/events";
import { GAS_ENTRY_POINTS } from "@britain-power/gas-network";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toDaily, toFlows } from "./national-gas.ts";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");

describe("toFlows", () => {
  const flows = toFlows(fixture("latest-gas-flows.csv"), GAS_ENTRY_POINTS)!;

  it("reads the newest complete reading from a real file", () => {
    expect(gasFlowsUpdated.schema.shape.data.safeParse(flows).success).toBe(true);
    // 22:10 on a winter evening, when UK clocks match UTC.
    expect(flows.measuredAt).toBe("2026-12-21T22:10:00.000Z");
    expect(flows.supplyMcmPerDay).toBeCloseTo(265.5, 1);
    expect(flows.demandMcmPerDay).toBeCloseTo(239.6, 1);
    expect(flows.linepackMcm).toBeCloseTo(349.6, 1);
    expect(flows.demand.local).toBeCloseTo(167.4, 1);
    expect(flows.exportRoutes?.ireland).toBeCloseTo(15.43, 2);
    expect(flows.exportRoutes?.belgium).toBeCloseTo(18.96, 2);
    // The routes are the same exports, counted another way.
    const routes = flows.exportRoutes!;
    expect(routes.ireland + routes.belgium + routes.netherlands).toBeCloseTo(flows.demand.exports, 0);
  });

  it("knows every entry point the file lists, and they add up to the total", () => {
    const byId = new Map(flows.entries.map((entry) => [entry.id, entry.mcmPerDay]));
    expect(byId.get("easington-langeled")).toBeCloseTo(56.17, 2);
    // The file's total includes a little that it does not itemise.
    const sum = flows.entries.reduce((total, entry) => total + entry.mcmPerDay, 0);
    expect(Math.abs(sum - flows.supplyMcmPerDay)).toBeLessThan(1);
  });

  it("gives nothing for a file with no complete reading", () => {
    expect(toFlows("Total supply,Published Time,Value,Timestamp\nTOTAL SUPPLY,21/12/2026 22:12,265,21/12/2026 22:10:00", GAS_ENTRY_POINTS)).toBeNull();
    expect(toFlows("", GAS_ENTRY_POINTS)).toBeNull();
  });
});

describe("toDaily", () => {
  const daily = toDaily(fixture("daily.csv"), "2026-12-22T13:05:00.000Z");

  it("takes the newest day of each figure from a real file", () => {
    expect(gasDailyUpdated.schema.shape.data.safeParse(daily).success).toBe(true);
    expect(daily.price).toEqual({ gasDay: "2026-12-21", pencePerKwh: 5.5815 });
    expect(daily.storage).toEqual({ gasDay: "2026-12-21", stockKwh: 12418901408, spaceKwh: 23047928914 });
    expect(daily.linepack?.gasDay).toBe("2026-12-22");
    expect(daily.linepack?.openingMcm).toBeCloseTo(362.03, 2);
    expect(daily.linepack?.predictedClosingMcm).toBeCloseTo(368.92, 2);
    expect(daily.balancingNotice).toBe(false);
  });

  it("leaves out what the file does not have", () => {
    const empty = toDaily("Applicable At,Applicable For,Data Item,Value,Generated Time,Quality Indicator\n", "2026-12-22T13:05:00.000Z");
    expect(empty).toEqual({ observedAt: "2026-12-22T13:05:00.000Z", price: null, storage: null, linepack: null, balancingNotice: null });
  });
});
