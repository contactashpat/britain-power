import { describe, expect, it } from "vitest";
import { formatAge, isStale, warnings } from "./freshness";
import type { Dashboard } from "./server/api";

const at = (minutesAgo: number) => new Date(Date.parse("2026-12-18T12:00:00Z") - minutesAgo * 60_000).toISOString();
const asOf = at(0);

const dashboard = (overrides: Partial<Dashboard>): Dashboard => ({
  asOf,
  fetchedAt: asOf,
  live: true,
  latest: {
    measuredAt: at(5),
    fuels: [],
    interconnectors: [],
    totals: { generationMw: 0, importMw: 0, exportMw: 0, supplyMw: 0 },
  },
  market: { price: null, carbon: null, household: null },
  generationHistory: { hours: 24, points: [] },
  marketHistory: { hours: 24, prices: [], carbon: [], household: [] },
  stations: { measuredAt: null, stations: [], windFarms: [] },
  frequency: { minutes: 60, points: [] },
  outages: { operators: [], outages: [] },
  status: null,
  ...overrides,
});

describe("isStale", () => {
  it("allows for each feed's normal delay", () => {
    expect(isStale("generation", at(15), asOf)).toBe(false);
    expect(isStale("generation", at(25), asOf)).toBe(true);
    expect(isStale("price", at(90), asOf)).toBe(false);
    expect(isStale("carbon", at(200), asOf)).toBe(true);
  });
});

describe("formatAge", () => {
  it("uses minutes, then hours, then days", () => {
    expect(formatAge(at(0), asOf)).toBe("less than a minute");
    expect(formatAge(at(1), asOf)).toBe("1 minute");
    expect(formatAge(at(35), asOf)).toBe("35 minutes");
    expect(formatAge(at(180), asOf)).toBe("3 hours");
    expect(formatAge(at(60 * 72), asOf)).toBe("3 days");
  });
});

describe("warnings", () => {
  it("says nothing when figures are live and recent", () => {
    expect(warnings(dashboard({}))).toEqual([]);
  });

  it("warns when readings have stopped arriving", () => {
    const [warning] = warnings(dashboard({ latest: { ...dashboard({}).latest!, measuredAt: at(45) } }));
    expect(warning).toContain("45 minutes ago");
  });

  it("warns when the data service cannot be reached", () => {
    const [warning] = warnings(dashboard({ live: false, fetchedAt: at(3) }));
    expect(warning).toContain("can't be reached");
    expect(warning).toContain("3 minutes ago");
  });
});
