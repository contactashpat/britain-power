import type { GasHistory, GasLatest } from "@britain-power/api-contract";
import { describe, expect, it } from "vitest";
import { gasByGroup, gasFlow, gasSupplyHistory, storageFill } from "./gas";

const entry = (id: string, group: string, mcmPerDay: number) => ({ id, label: id, group, lon: 0, lat: 55, mcmPerDay });
const flows = (overrides: Partial<NonNullable<GasLatest["flows"]>> = {}): NonNullable<GasLatest["flows"]> => ({
  measuredAt: "2026-12-22T14:00:00.000Z",
  supplyMcmPerDay: 200,
  demandMcmPerDay: 190,
  linepackMcm: 350,
  entries: [entry("a", "northSea", 60), entry("b", "northSea", 30), entry("c", "norway", 70), entry("d", "lng", 40)],
  demand: { local: 120, powerStations: 50, industry: 5, storage: 0, exports: 15 },
  exportRoutes: null,
  ...overrides,
});
const total = (nodes: { mw: number }[]) => nodes.reduce((sum, node) => sum + node.mw, 0);

describe("gasByGroup", () => {
  it("adds entry points up by where the gas is from, largest first", () => {
    expect(gasByGroup(flows()).map((group) => [group.key, group.mcmPerDay])).toEqual([
      ["northSea", 90],
      ["norway", 70],
      ["lng", 40],
      ["continent", 0],
      ["storage", 0],
    ]);
  });
});

describe("gasFlow", () => {
  it("shows the surplus as gas filling the pipes, so both sides add up", () => {
    const { sources, uses } = gasFlow(flows());
    expect(uses.at(-1)).toMatchObject({ key: "pipes", label: "Into the pipes", mw: 10 });
    expect(total(sources)).toBeCloseTo(total(uses), 6);
    expect(uses.some((use) => use.key === "storage")).toBe(false);
  });

  it("shows a shortfall as gas drawn from the pipes", () => {
    const { sources, uses } = gasFlow(flows({ demand: { local: 150, powerStations: 50, industry: 5, storage: 0, exports: 15 } }));
    expect(sources.at(-1)).toMatchObject({ key: "pipes", label: "From the pipes", mw: 20 });
    expect(total(sources)).toBeCloseTo(total(uses), 6);
  });

  it("names supply the feed does not itemise", () => {
    const { sources } = gasFlow(flows({ supplyMcmPerDay: 205 }));
    expect(sources.find((source) => source.key === "other")?.mw).toBe(5);
  });
});

describe("storageFill", () => {
  it("is the stock as a share of stock plus room", () => {
    expect(storageFill({ gasDay: "2026-12-21", stockKwh: 35, spaceKwh: 65 })).toBeCloseTo(0.35, 6);
    expect(storageFill(null)).toBeNull();
  });
});

describe("gasSupplyHistory", () => {
  it("gives a series per source that has ever supplied anything", () => {
    const history: GasHistory = {
      hours: 24,
      points: [
        { measuredAt: "2026-12-22T13:00:00.000Z", supplyMcmPerDay: 100, demandMcmPerDay: 100, linepackMcm: 350, groups: { northSea: 60, norway: 40 } },
        { measuredAt: "2026-12-22T14:00:00.000Z", supplyMcmPerDay: 110, demandMcmPerDay: 100, linepackMcm: 351, groups: { northSea: 60, norway: 40, lng: 10 } },
      ],
    };
    const { times, series } = gasSupplyHistory(history);
    expect(times).toHaveLength(2);
    expect(series.map((each) => [each.key, each.values])).toEqual([
      ["northSea", [60, 60]],
      ["norway", [40, 40]],
      ["lng", [0, 10]],
    ]);
  });
});
