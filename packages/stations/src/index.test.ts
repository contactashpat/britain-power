import { describe, expect, it } from "vitest";
import { METERED, METERED_WIND_FARMS, STATIONS, WIND_FARMS } from "./index.ts";
import windFarmUnits from "./wind-farm-units.json" with { type: "json" };

describe("the smaller wind farms that report to the grid", () => {
  it("are each found once in the list of farms", () => {
    for (const name of Object.keys(windFarmUnits)) {
      expect(WIND_FARMS.filter((farm) => farm.name === name), name).toHaveLength(1);
    }
    expect(METERED_WIND_FARMS).toHaveLength(Object.keys(windFarmUnits).length);
  });

  it("share no unit and no id with each other or with a large station", () => {
    const units = METERED.flatMap((station) => station.units);
    const ids = METERED.map((station) => station.id);
    expect(new Set(units).size).toBe(units.length);
    expect(new Set(ids).size).toBe(ids.length);
    expect(METERED).toHaveLength(STATIONS.length + METERED_WIND_FARMS.length);
  });
});
