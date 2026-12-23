import type { EuropeLatest, LatestGeneration } from "@britain-power/api-contract";
import { describe, expect, it } from "vitest";
import { borderFlows, britainMix, combined, countryMixes, flowDotPx, shadeOf } from "./europe";

const sources = (over: Partial<Record<string, number>>) =>
  ({ nuclear: 0, wind: 0, solar: 0, hydro: 0, biomass: 0, gas: 0, coal: 0, oil: 0, other: 0, ...over }) as EuropeLatest["countries"][number]["generation"] extends infer G
    ? G extends { sources: infer S } ? S : never
    : never;
const country = (code: string, over: Partial<Record<string, number>> | null, eurPerMwh: number | null = null): EuropeLatest["countries"][number] => ({
  code,
  name: code,
  generation: over && { measuredAt: "2026-12-23T10:00:00.000Z", sources: sources(over), netImportMw: -500 },
  price: eurPerMwh === null ? null : { periodStart: "2026-12-23T12:00:00.000Z", eurPerMwh, zoneNote: null },
});

describe("europe", () => {
  const europe: EuropeLatest = {
    countries: [country("PL", { coal: 700, gas: 200, wind: 100 }, 120), country("FR", { nuclear: 700, hydro: 100, gas: 200 }, 90), country("IE", null)],
    flows: [],
  };

  it("lists countries with figures, cleanest first, and leaves out the rest", () => {
    const mixes = countryMixes(europe, null);
    expect(mixes.map((each) => each.code)).toEqual(["FR", "PL"]);
    expect(mixes[0]).toMatchObject({ totalMw: 1000, lowCarbon: 0.8, biggest: "nuclear", price: { amount: 90, currency: "€" } });
    expect(mixes[1]).toMatchObject({ lowCarbon: 0.1, biggest: "coal" });
  });

  it("puts Britain in the same terms", () => {
    const generation: LatestGeneration = {
      measuredAt: "2026-12-23T12:00:00.000Z",
      fuels: [{ fuel: "wind", mw: 600 }, { fuel: "gas", mw: 300 }, { fuel: "pumpedStorage", mw: -50 }, { fuel: "nuclear", mw: 100 }],
      interconnectors: [],
      totals: { generationMw: 1000, importMw: 200, exportMw: 50, supplyMw: 1150 },
    };
    expect(britainMix(generation, 80)).toMatchObject({ code: "GB", totalMw: 1000, lowCarbon: 0.7, biggest: "wind", netImportMw: 150, price: { currency: "£" } });
    expect(britainMix(null, null)).toBeNull();
    expect(countryMixes(europe, britainMix(generation, null)).map((each) => each.code)).toEqual(["FR", "GB", "PL"]);
  });

  it("adds the countries up", () => {
    expect(combined(countryMixes(europe, null))).toMatchObject({ totalMw: 2000, lowCarbon: 0.45 });
    expect(combined([])).toBeNull();
  });

  it("shades by low-carbon share", () => {
    expect([0, 0.19, 0.2, 0.55, 0.8, 1].map((share) => shadeOf(share).label)).toEqual(["Under 20%", "Under 20%", "20–40%", "40–60%", "Over 80%", "Over 80%"]);
  });
});

describe("borderFlows", () => {
  const places = { FR: { x: 0, y: 0 }, ES: { x: 0, y: 100 }, BE: { x: 10, y: 0 } };
  const flow = (from: string, to: string, mw: number) => ({ from, to, mw, measuredAt: "2026-12-23T17:00:00.000Z" });

  it("draws from the sender towards the receiver, stopping short of both", () => {
    const [border] = borderFlows([flow("FR", "ES", 3000)], places);
    expect(border!.line).toEqual({ x1: 0, y1: 15, x2: 0, y2: 85, length: 70 });
  });

  it("keeps a line between close neighbours", () => {
    const [border] = borderFlows([flow("FR", "BE", 1000)], places);
    expect(border!.line.length).toBeCloseTo(4);
  });

  it("puts the busiest border first and drops idle ones and countries off the map", () => {
    const borders = borderFlows([flow("FR", "BE", 20), flow("FR", "ES", 900), flow("BE", "FR", 2000), flow("FR", "CH", 3000)], places);
    expect(borders.map((border) => border.key)).toEqual(["BE-FR", "FR-ES"]);
  });

  it("sizes dots by flow, within limits", () => {
    expect(flowDotPx(60)).toBe(2.5);
    expect(flowDotPx(2000)).toBe(5);
    expect(flowDotPx(9000)).toBe(7);
  });
});
