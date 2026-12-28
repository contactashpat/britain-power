import { financesIndicatorUpdated } from "@britain-power/events";
import type { OnsAnswer } from "@britain-power/ons";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { added, FINANCES_SERIES, pathOf, toFinancesUpdate, twelveMonthTotals } from "./series.ts";

// Real answers, saved on 28 December 2026 and cut down to their last thirty months.
const read = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8")) as OnsAnswer;
const valid = (data: unknown) => financesIndicatorUpdated.schema.shape.data.safeParse(data).success;
const series = (indicator: string) => FINANCES_SERIES.find((each) => each.indicator === indicator)!;
const months = (values: number[], from = 1) => values.map((value, index) => ({ period: `2025-${String(from + index).padStart(2, "0")}-01`, value }));

describe("toFinancesUpdate", () => {
  it("turns real monthly borrowing into twelve-month totals in billions, as a positive number", () => {
    const update = toFinancesUpdate(series("borrowing"), [read("ons-j5ii.json")])!;
    expect(valid(update)).toBe(true);
    // Thirty months give nineteen totals.
    expect(update.points).toHaveLength(19);
    expect(update.points.at(-1)).toEqual({ period: "2026-11-01", value: 119.9 });
    expect(update.points.at(-2)).toEqual({ period: "2026-10-01", value: 121.1 });
    expect(update).toMatchObject({ releasedOn: "2026-12-22", nextReleaseOn: "2027-01-22" });
  });

  it("passes a level through as it is", () => {
    const update = toFinancesUpdate(series("debtShare"), [read("ons-hf6x.json")])!;
    expect(valid(update)).toBe(true);
    expect(update.points).toHaveLength(30);
    expect(update.points.at(-1)).toEqual({ period: "2026-11-01", value: 95.8 });
  });

  it("says when there is nothing to publish", () => {
    expect(toFinancesUpdate(series("debt"), [{ description: {}, months: [], quarters: [] }])).toBeNull();
    // Fewer than twelve months can't make a total.
    expect(toFinancesUpdate(series("vat"), [{ description: {}, months: [{ date: "2026 NOV", value: "1000" }], quarters: [] }])).toBeNull();
  });
});

describe("the sums", () => {
  it("adds series together only where every one has the month", () => {
    expect(added([months([1, 2, 3]), months([10, 20], 2)])).toEqual(months([12, 23], 2));
    expect(added([])).toEqual([]);
  });

  it("totals each run of twelve months", () => {
    const year = months(Array.from({ length: 12 }, () => 1000));
    expect(twelveMonthTotals(year)).toEqual([{ period: "2025-12-01", value: 12 }]);
    expect(twelveMonthTotals(year.slice(1))).toEqual([]);
  });

  it("makes no total across a missing month", () => {
    const gappy = [...months(Array.from({ length: 11 }, () => 1000)), { period: "2026-01-01", value: 1000 }];
    expect(twelveMonthTotals(gappy)).toEqual([]);
  });

  it("names every measure once and finds its address", () => {
    expect(new Set(FINANCES_SERIES.map((each) => each.indicator)).size).toBe(FINANCES_SERIES.length);
    expect(pathOf("J5II")).toBe("/economy/governmentpublicsectorandtaxes/publicsectorfinance/timeseries/j5ii/pusf");
  });
});
