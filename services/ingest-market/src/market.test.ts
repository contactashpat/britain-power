import { marketCarbonUpdated, marketHouseholdUpdated, marketPriceUpdated } from "@britain-power/events";
import { describe, expect, it } from "vitest";
import { carbonVersion, toCarbon, type CarbonRow } from "./carbon.ts";
import carbonFixture from "./fixtures/carbon.json" with { type: "json" };
import ratesFixture from "./fixtures/octopus-rates.json" with { type: "json" };
import { toHouseholdPrices } from "./household.ts";
import priceFixture from "./fixtures/market-index.json" with { type: "json" };
import { toPrices, type MarketIndexRow } from "./price.ts";

describe("toPrices", () => {
  it("turns a real response into contract-valid prices, oldest first", () => {
    const prices = toPrices(priceFixture.data as MarketIndexRow[]);
    expect(prices.length).toBeGreaterThan(0);
    for (const price of prices) marketPriceUpdated.schema.shape.data.parse(price);
    const times = prices.map((p) => Date.parse(p.periodStart));
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it("weights by volume and ignores an exchange with no trades", () => {
    const startTime = "2026-01-01T00:00:00Z";
    expect(
      toPrices([
        { startTime, price: 100, volume: 300 },
        { startTime, price: 200, volume: 100 },
        { startTime, price: 0, volume: 0 },
      ]),
    ).toEqual([{ periodStart: "2026-01-01T00:00:00.000Z", gbpPerMwh: 125, volumeMwh: 400 }]);
  });

  it("leaves out a period with no trades", () => {
    expect(toPrices([{ startTime: "2026-01-01T00:00:00Z", price: 0, volume: 0 }])).toEqual([]);
  });
});

describe("toCarbon", () => {
  it("turns a real response into contract-valid readings", () => {
    const readings = toCarbon(carbonFixture.data as CarbonRow[]);
    expect(readings).toHaveLength(carbonFixture.data.length);
    for (const reading of readings) marketCarbonUpdated.schema.shape.data.parse(reading);
  });

  it("gives a revised period a new version", () => {
    const row = (actual: number | null): CarbonRow => ({
      from: "2026-01-01T00:00Z",
      intensity: { forecast: 90, actual, index: "low" },
    });
    const [pending] = toCarbon([row(null)]);
    const [measured] = toCarbon([row(95)]);
    expect(pending?.actualGramsPerKwh).toBeNull();
    expect(carbonVersion(pending!)).not.toBe(carbonVersion(measured!));
    expect(carbonVersion(measured!)).toBe(carbonVersion(toCarbon([row(95)])[0]!));
  });

  it("skips a row with an unknown rating", () => {
    expect(toCarbon([{ from: "2026-01-01T00:00Z", intensity: { forecast: 90, actual: null, index: "purple" } }])).toEqual([]);
  });
});

describe("toHouseholdPrices", () => {
  it("turns a real response into contract-valid prices, oldest first", () => {
    const prices = toHouseholdPrices(ratesFixture.results);
    expect(prices).toHaveLength(ratesFixture.results.length);
    for (const price of prices) marketHouseholdUpdated.schema.shape.data.parse(price);
    const times = prices.map((p) => Date.parse(p.periodStart));
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it("uses the price a household pays, VAT included", () => {
    expect(
      toHouseholdPrices([{ valid_from: "2026-01-01T00:00:00Z", value_inc_vat: 21 }]),
    ).toEqual([{ periodStart: "2026-01-01T00:00:00.000Z", pencePerKwh: 21 }]);
  });
});
