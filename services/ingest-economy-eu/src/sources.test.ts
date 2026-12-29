import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { eurostatSeries, periodStart, toBundesbankUpdate, toEcbUpdate, toEurostatUpdate, type EurostatAnswer } from "./sources.ts";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const seriesOf = (indicator: string) => eurostatSeries("DE").find((series) => series.indicator === indicator)!;

describe("periodStart", () => {
  it("gives the first day of a month or a quarter", () => {
    expect(periodStart("2026-10")).toBe("2026-10-01");
    expect(periodStart("2026-Q1")).toBe("2026-01-01");
    expect(periodStart("2026-Q3")).toBe("2026-07-01");
    expect(periodStart("2026")).toBeNull();
  });
});

describe("eurostatSeries", () => {
  it("asks for each country by its own code", () => {
    expect(eurostatSeries("FR").every((series) => series.country === "FR" && series.filters.geo === "FR")).toBe(true);
  });

  it("reads a monthly bond yield only where there is no daily one", () => {
    expect(eurostatSeries("DE").map((series) => series.indicator)).not.toContain("giltYield10y");
    expect(eurostatSeries("FR").find((series) => series.indicator === "giltYield10y")).toMatchObject({ frequency: "monthly", dataset: "irt_lt_mcby_m" });
  });
});

describe("toEurostatUpdate", () => {
  it("files the figures under the series' country", () => {
    const french = eurostatSeries("FR").find((series) => series.indicator === "unemployment")!;
    expect(toEurostatUpdate(french, JSON.parse(fixture("eurostat-unemployment.json")) as EurostatAnswer)?.country).toBe("FR");
    expect(toEcbUpdate(fixture("ecb.csv"), "2026-12-28", "FR")?.country).toBe("FR");
  });

  const unemployment = JSON.parse(fixture("eurostat-unemployment.json")) as EurostatAnswer;

  it("reads a monthly series, leaving out months with no figure yet", () => {
    const update = toEurostatUpdate(seriesOf("unemployment"), unemployment)!;
    expect(update).toMatchObject({ country: "DE", indicator: "unemployment", frequency: "monthly", releasedOn: "2026-12-22", nextReleaseOn: null });
    expect(update.points[0]).toEqual({ period: "2025-06-01", value: 3.7 });
    // November 2026 is in the table's list of months but has no figure.
    expect(update.points.at(-1)).toEqual({ period: "2026-10-01", value: 4.1 });
    expect(update.points).toHaveLength(17);
  });

  it("reads a quarterly series", () => {
    const update = toEurostatUpdate(seriesOf("gdpGrowth"), JSON.parse(fixture("eurostat-growth.json")) as EurostatAnswer)!;
    expect(update.frequency).toBe("quarterly");
    expect(update.points.slice(-2)).toEqual([
      { period: "2026-04-01", value: 0.3 },
      { period: "2026-07-01", value: 0.1 },
    ]);
  });

  it("refuses an answer that holds more than one series", () => {
    const two = { ...unemployment, size: unemployment.size.map((size, index) => (unemployment.id[index] === "sex" ? 2 : size)) };
    expect(() => toEurostatUpdate(seriesOf("unemployment"), two)).toThrow(/more than one series/);
  });

  it("gives null for an answer with no figures", () => {
    expect(toEurostatUpdate(seriesOf("unemployment"), { ...unemployment, value: {} })).toBeNull();
  });
});

describe("toEcbUpdate", () => {
  it("reads the rate for each day, up to today", () => {
    const update = toEcbUpdate(fixture("ecb.csv"), "2026-12-28", "DE")!;
    expect(update).toMatchObject({ country: "DE", indicator: "bankRate", frequency: "daily" });
    expect(update.points[0]).toEqual({ period: "1999-01-01", value: 2 });
    expect(update.points.at(-1)).toEqual({ period: "2026-12-28", value: 2.75 });
  });

  it("says so when the table has changed shape", () => {
    expect(() => toEcbUpdate("A,B\n1,2", "2026-12-28", "DE")).toThrow(/no date or value column/);
  });
});

describe("toBundesbankUpdate", () => {
  it("skips the lines about the series and the days without trading", () => {
    const update = toBundesbankUpdate(fixture("bundesbank.csv"))!;
    expect(update).toMatchObject({ country: "DE", indicator: "giltYield10y", frequency: "daily" });
    expect(update.points.slice(0, 2)).toEqual([
      { period: "2026-11-02", value: 3.34 },
      { period: "2026-11-03", value: 3.35 },
    ]);
    expect(update.points.every((point) => Number.isFinite(point.value))).toBe(true);
  });

  it("gives null for a table with no figures", () => {
    expect(toBundesbankUpdate("nothing,here")).toBeNull();
  });
});
