import { europeFlowsUpdated, europeGenerationUpdated } from "@britain-power/events";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toFlows, toGeneration, toPrice, type CrossBorder, type PublicPower } from "./energy-charts.ts";

describe("toGeneration", () => {
  // A real answer for France.
  const france = JSON.parse(readFileSync(new URL("./fixtures/public-power-fr.json", import.meta.url), "utf8")) as PublicPower;

  it("reads the newest complete moment from a real answer", () => {
    const generation = toGeneration(france)!;
    expect(europeGenerationUpdated.schema.shape.data.safeParse({ country: "FR", ...generation }).success).toBe(true);
    // France runs mostly on nuclear power.
    const total = Object.values(generation.sources).reduce((sum, mw) => sum + mw, 0);
    expect(generation.sources.nuclear / total).toBeGreaterThan(0.5);
    expect(generation.netImportMw).not.toBeNull();
  });

  const power = (types: Record<string, (number | null)[]>): PublicPower => ({
    unix_seconds: [1_800_000_000, 1_800_000_900, 1_800_001_800],
    production_types: Object.entries(types).map(([name, data]) => ({ name, data })),
  });

  it("groups their series into our kinds and leaves out what isn't generation", () => {
    const generation = toGeneration(
      power({
        "Wind onshore": [100, 110, 120],
        "Wind offshore": [10, 20, 30],
        "Fossil hard coal": [50, 50, -2],
        "Hydro pumped storage consumption": [-40, -40, -40],
        Load: [900, 900, 900],
        "Cross border electricity trading": [5, -70, -80],
      }),
    )!;
    expect(generation.sources).toMatchObject({ wind: 150, coal: 0, nuclear: 0 });
    expect(generation.netImportMw).toBe(-80);
  });

  it("steps back past a moment that is only partly reported", () => {
    const generation = toGeneration(power({ Nuclear: [900, 910, null], Solar: [0, 5, 6], Battery: [null, null, null] }))!;
    expect(generation.measuredAt).toBe(new Date(1_800_000_900_000).toISOString());
    expect(generation.sources).toMatchObject({ nuclear: 910, solar: 5 });
  });

  it("carries a small series forward rather than wait for it", () => {
    const generation = toGeneration(power({ Nuclear: [900, 910, 920], Solar: [0, 5, 6], "Fossil oil": [10, null, null] }))!;
    expect(generation.measuredAt).toBe(new Date(1_800_001_800_000).toISOString());
    expect(generation.sources).toMatchObject({ nuclear: 920, solar: 6, oil: 10 });
  });

  it("gives nothing when there is nothing complete", () => {
    expect(toGeneration(power({ Load: [1, 2, 3] }))).toBeNull();
    expect(toGeneration(power({ Nuclear: [null, null, 5], Solar: [1, null, null] }))).toBeNull();
  });
});

describe("toPrice", () => {
  const prices = { unix_seconds: [1_800_000_000, 1_800_000_900, 1_800_001_800], price: [40, 55.5, null], unit: "EUR / MWh" };

  it("finds the price for the period now falls in", () => {
    expect(toPrice(prices, 1_800_001_000_000)).toEqual({ periodStart: new Date(1_800_000_900_000).toISOString(), eurPerMwh: 55.5 });
  });

  it("gives nothing outside the day or where the price is missing", () => {
    expect(toPrice(prices, 1_800_002_000_000)).toBeNull();
    expect(toPrice(prices, 1_800_009_000_000)).toBeNull();
  });

  it("refuses prices in another unit", () => {
    expect(() => toPrice({ ...prices, unit: "GBP / MWh" }, 1_800_001_000_000)).toThrow();
  });
});

describe("toFlows", () => {
  // A real answer for Germany, on an evening when it was selling to nearly every neighbour.
  const germany = JSON.parse(readFileSync(new URL("./fixtures/cross-border-de.json", import.meta.url), "utf8")) as CrossBorder;

  it("reads each border from a real answer", () => {
    const flows = toFlows(germany);
    expect(europeFlowsUpdated.schema.shape.data.safeParse({ country: "DE", flows }).success).toBe(true);
    expect(flows.map((flow) => flow.neighbour)).toEqual(expect.arrayContaining(["AT", "FR", "NL", "PL", "CH"]));
    // Their own total is not a neighbour.
    expect(flows).toHaveLength(germany.countries.length - 1);
    // The half-filled newest slot says 0.663 GW to Austria; the one before it, 1.808.
    expect(flows.find((flow) => flow.neighbour === "AT")!.importMw).toBe(-1808);
  });

  const HOUR = 3600;
  const borders = (countries: Record<string, (number | null)[]>, step = HOUR): CrossBorder => ({
    unix_seconds: Object.values(countries)[0]!.map((_, index) => 1_800_000_000 + index * step),
    countries: Object.entries(countries).map(([name, data]) => ({ name, data })),
  });

  it("turns gigawatts into megawatts and never uses the newest slot", () => {
    expect(toFlows(borders({ France: [1.5, -0.25, 9], sum: [1.5, -0.25, 9], Atlantis: [1, 1, 1] }))).toEqual([
      { neighbour: "FR", measuredAt: new Date((1_800_000_000 + HOUR) * 1000).toISOString(), importMw: -250 },
    ]);
  });

  it("looks past zeros standing in for figures that have not arrived", () => {
    const [flow] = toFlows(borders({ "United Kingdom": [-0.62, -0.62, 0, 0, 0] }));
    expect(flow).toMatchObject({ neighbour: "GB", importMw: -620, measuredAt: new Date((1_800_000_000 + HOUR) * 1000).toISOString() });
  });

  it("takes a border showing only zeros for three hours to be carrying nothing", () => {
    const [flow] = toFlows(borders({ Sweden: [0.4, 0, 0, 0, 0, 0, 0] }));
    expect(flow).toMatchObject({ neighbour: "SE", importMw: 0 });
  });

  it("leaves out a border with no figures at all", () => {
    expect(toFlows(borders({ Norway: [null, null, null] }))).toEqual([]);
    expect(toFlows(borders({ Norway: [1] }))).toEqual([]);
  });
});
