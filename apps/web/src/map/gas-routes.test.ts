import type { GasLatest } from "@britain-power/api-contract";
import { describe, expect, it } from "vitest";
import { dotSpeed, gasRoutes } from "./gas-routes";

type Flows = NonNullable<GasLatest["flows"]>;
const entry = (id: string, mcmPerDay: number): Flows["entries"][number] => ({ id, label: id, group: "northSea", lon: 0, lat: 53, mcmPerDay });
const flows = (entries: Flows["entries"], exportRoutes: Flows["exportRoutes"]): Flows => ({
  measuredAt: "2026-12-22T14:00:00.000Z",
  supplyMcmPerDay: 280,
  demandMcmPerDay: 280,
  linepackMcm: 350,
  entries,
  demand: { local: 200, powerStations: 50, industry: 5, storage: 0, exports: 25 },
  exportRoutes,
});
const route = (result: ReturnType<typeof gasRoutes>, id: string) => result.routes.find((each) => each.id === id)!;

describe("gasRoutes", () => {
  it("sends what lands at St Fergus south, less what leaves for Ireland", () => {
    const result = gasRoutes(flows([entry("st-fergus-shell", 30), entry("st-fergus-nsmp", 20)], { ireland: 14, belgium: 0, netherlands: 0 }));
    expect(route(result, "sea-st-fergus").flow).toBe(50);
    expect(route(result, "land-scotland").flow).toBe(50);
    expect(route(result, "sea-ireland").flow).toBe(14);
    expect(route(result, "land-borders").flow).toBe(36);
  });

  it("turns an interconnector round when gas is leaving through it", () => {
    const importing = gasRoutes(flows([entry("bacton-ic", 12)], { ireland: 0, belgium: 0, netherlands: 0 }));
    const exporting = gasRoutes(flows([entry("bacton-ic", 0)], { ireland: 0, belgium: 20, netherlands: 0 }));
    expect(route(importing, "sea-belgium").flow).toBe(12);
    expect(route(exporting, "sea-belgium").flow).toBe(20);
    // The line ends at Bacton when importing and starts there when exporting.
    expect(route(importing, "sea-belgium").points.at(-1)).toEqual(route(exporting, "sea-belgium").points[0]);
    // Gas then crosses Norfolk towards Bacton, not away from it.
    expect(route(exporting, "land-norfolk").flow).toBe(20);
    expect(route(exporting, "land-norfolk").points.at(-1)).toEqual(route(exporting, "sea-belgium").points[0]);
    expect(exporting.labels.find((label) => label.id === "belgium")).toMatchObject({ flow: 20, out: true });
  });

  it("says nothing about exports it was not told", () => {
    const result = gasRoutes(flows([entry("bacton-ic", 5)], null));
    expect(route(result, "sea-ireland").flow).toBe(0);
    expect(result.labels.find((label) => label.id === "ireland")?.flow).toBeNull();
  });

  it("moves dots faster for bigger flows", () => {
    expect(dotSpeed(60)).toBeGreaterThan(dotSpeed(5));
  });
});
