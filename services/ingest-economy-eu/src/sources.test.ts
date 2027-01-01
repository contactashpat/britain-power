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

describe("the wider list of countries", () => {
  it("gives only euro countries the European Central Bank's rate", async () => {
    const { EURO_COUNTRIES, EUROPEAN_COUNTRIES } = await import("./sources.ts");
    expect(EURO_COUNTRIES).not.toContain("SE");
    expect(EUROPEAN_COUNTRIES).toEqual(expect.arrayContaining(["IT", "ES", "NL", "SE", "DK", "NO"]));
  });

  it("reads no Eurostat bond yield for Norway, which has none there", () => {
    expect(eurostatSeries("NO").map((series) => series.indicator)).not.toContain("giltYield10y");
    expect(eurostatSeries("SE").map((series) => series.indicator)).toContain("giltYield10y");
  });
});

describe("toRiksbankUpdate", () => {
  it("reads Sweden's rate for each day", async () => {
    const { toRiksbankUpdate } = await import("./sources.ts");
    const update = toRiksbankUpdate(JSON.parse(fixture("riksbank.json")))!;
    expect(update).toMatchObject({ country: "SE", indicator: "bankRate", frequency: "daily" });
    expect(update.points[0]).toEqual({ period: "1994-06-01", value: 6.95 });
    expect(update.points.at(-1)).toEqual({ period: "2026-12-30", value: 2 });
  });
});

describe("toNationalbankenUpdate", () => {
  it("fills every day with the rate in force, from the days Denmark's rate changed", async () => {
    const { toNationalbankenUpdate } = await import("./sources.ts");
    const update = toNationalbankenUpdate(JSON.parse(fixture("nationalbanken.json")), "2026-12-31")!;
    expect(update).toMatchObject({ country: "DK", indicator: "bankRate", frequency: "daily" });
    expect(update.points[0]).toEqual({ period: "1992-04-01", value: 9.9 });
    const on = (day: string) => update.points.find((point) => point.period === day)?.value;
    expect([on("2026-12-17"), on("2026-12-18"), on("2026-12-31")]).toEqual([2.1, 2.35, 2.35]);
    expect(update.points.at(-1)!.period).toBe("2026-12-31");
    expect(new Set(update.points.map((point) => point.period)).size).toBe(update.points.length);
  });

  it("leaves out a change dated after today", async () => {
    const { toNationalbankenUpdate } = await import("./sources.ts");
    const rate = (date: string, value: number) => ({ rateCode: { code: "IND" }, date: `${date}T00:00:00`, rate: value });
    const update = toNationalbankenUpdate({ rates: [rate("2026-12-01", 2), rate("2027-01-05", 3), { ...rate("2026-12-02", 9), rateCode: { code: "UDL" } }] }, "2026-12-03")!;
    expect(update.points).toEqual([{ period: "2026-12-01", value: 2 }, { period: "2026-12-02", value: 2 }, { period: "2026-12-03", value: 2 }]);
  });
});

describe("toNorgesBankUpdate", () => {
  it("reads Norway's rate and bond yield from tables split by semicolons", async () => {
    const { toNorgesBankUpdate } = await import("./sources.ts");
    const rate = toNorgesBankUpdate(fixture("norges-bank-rate.csv"), "bankRate")!;
    expect(rate).toMatchObject({ country: "NO", indicator: "bankRate", frequency: "daily" });
    expect(rate.points.at(-1)).toEqual({ period: "2026-12-30", value: 4.5 });
    expect(toNorgesBankUpdate(fixture("norges-bank-yield.csv"), "giltYield10y")!.points.at(-1)).toEqual({ period: "2026-12-30", value: 4.36 });
  });

  it("says so when the table has changed shape", async () => {
    const { toNorgesBankUpdate } = await import("./sources.ts");
    expect(() => toNorgesBankUpdate("a;b\n1;2", "bankRate")).toThrow();
  });
});
