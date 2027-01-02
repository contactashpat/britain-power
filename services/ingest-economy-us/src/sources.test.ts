import { economyIndicatorUpdated } from "@britain-power/events";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toBlsUpdates, toFedUpdate, toGrowthUpdate, toTreasuryUpdate, yearOnYear, yearWindows, type BlsAnswer, type FedAnswer } from "./sources.ts";

// Real answers, saved on 28 December 2026.
const read = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const valid = (data: unknown) => economyIndicatorUpdated.schema.shape.data.safeParse(data).success;

describe("Bureau of Labor Statistics", () => {
  const updates = toBlsUpdates([JSON.parse(read("bls.json")) as BlsAnswer]);
  const of = (indicator: string) => updates.find((update) => update.indicator === indicator)!;

  it("reads unemployment as it is, for the United States", () => {
    expect(updates.every(valid)).toBe(true);
    expect(updates.every((update) => update.country === "US")).toBe(true);
    expect(of("unemployment").points.at(-1)).toEqual({ period: "2026-11-01", value: 4 });
    expect(of("unemployment").points[0]!.period).toBe("2024-01-01");
  });

  it("turns the price index into inflation on a year earlier", () => {
    // 336.040 in November 2026 against 324.122 a year before.
    expect(of("inflation").points.at(-1)).toEqual({ period: "2026-11-01", value: 3.7 });
    // Three years of prices give two of inflation.
    expect(of("inflation").points[0]!.period).toBe("2025-01-01");
  });

  it("skips the month the bureau could not collect, and the month a year after it", () => {
    // No prices were collected for October 2025, during a government shutdown.
    const months = of("inflation").points.map((point) => point.period);
    expect(months).not.toContain("2025-10-01");
    expect(months).not.toContain("2026-10-01");
    expect(months).toContain("2026-09-01");
  });

  it("works out pay growth the same way", () => {
    expect(of("wageGrowth").points.at(-1)!.period).toBe("2026-11-01");
    expect(of("wageGrowth").points.at(-1)!.value).toBeGreaterThan(0);
  });

  it("refuses an answer that says the request failed", () => {
    expect(() => toBlsUpdates([{ status: "REQUEST_NOT_PROCESSED", message: ["daily threshold reached"] }])).toThrow(/daily threshold/);
  });

  it("covers a run of years in windows of ten", () => {
    expect(yearWindows(1990, 2026)).toEqual([[1990, 1996], [1997, 2006], [2007, 2016], [2017, 2026]]);
    expect(yearWindows(2020, 2026)).toEqual([[2020, 2026]]);
  });

  it("compares only with the same month a year earlier", () => {
    const points = [{ period: "2025-01-01", value: 100 }, { period: "2025-02-01", value: 100 }, { period: "2026-01-01", value: 103 }];
    expect(yearOnYear(points)).toEqual([{ period: "2026-01-01", value: 3 }]);
  });
});

describe("Federal Reserve rate", () => {
  it("takes the top of the target range", () => {
    const update = toFedUpdate(JSON.parse(read("fed.json")) as FedAnswer)!;
    expect(valid(update)).toBe(true);
    expect(update).toMatchObject({ country: "US", indicator: "bankRate", frequency: "daily" });
    expect(update.points.at(-1)).toEqual({ period: "2026-12-23", value: 4.25 });
    expect(update.points[0]!.period < update.points.at(-1)!.period).toBe(true);
  });

  it("takes the single target from before there was a range", () => {
    expect(toFedUpdate({ refRates: [{ effectiveDate: "2000-07-10", targetRateFrom: 6.5 }] })!.points).toEqual([{ period: "2000-07-10", value: 6.5 }]);
    expect(toFedUpdate({ refRates: [{ effectiveDate: "2000-07-10" }] })).toBeNull();
  });
});

describe("Treasury yields", () => {
  it("reads the ten-year column, oldest first", () => {
    const update = toTreasuryUpdate([read("treasury.csv")])!;
    expect(valid(update)).toBe(true);
    expect(update).toMatchObject({ country: "US", indicator: "giltYield10y", frequency: "daily" });
    expect(update.points.at(-1)).toEqual({ period: "2026-12-24", value: 5.04 });
    expect(update.points).toHaveLength(11);
  });

  it("skips a day with no figure and refuses a page that is not the table", () => {
    expect(toTreasuryUpdate(['Date,"10 Yr"\n01/02/1990,7.94\n01/03/1990,N/A\n01/04/1990,'])!.points).toEqual([{ period: "1990-01-02", value: 7.94 }]);
    expect(() => toTreasuryUpdate(["<html>Sorry</html>"])).toThrow();
  });
});

describe("growth", () => {
  it("reads quarters, oldest first, to one decimal place", () => {
    const update = toGrowthUpdate(read("oecd.csv"))!;
    expect(valid(update)).toBe(true);
    expect(update).toMatchObject({ country: "US", indicator: "gdpGrowth", frequency: "quarterly" });
    expect(update.points[0]).toEqual({ period: "2024-01-01", value: 0.4 });
    expect(update.points.at(-1)).toEqual({ period: "2026-07-01", value: 1 });
  });

  it("refuses a page that is not the table", () => {
    expect(() => toGrowthUpdate("<html>Sorry</html>")).toThrow();
  });
});

describe("mayHaveNoTable", () => {
  it("lets a new year go without a table for its first fortnight only", async () => {
    const { mayHaveNoTable } = await import("./sources.ts");
    expect(mayHaveNoTable(2027, "2027-01-02")).toBe(true);
    expect(mayHaveNoTable(2027, "2027-01-14")).toBe(true);
    expect(mayHaveNoTable(2027, "2027-01-15")).toBe(false);
    expect(mayHaveNoTable(2026, "2027-01-02")).toBe(false);
  });
});
