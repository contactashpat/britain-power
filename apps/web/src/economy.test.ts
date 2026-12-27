import { describe, expect, it } from "vitest";
import { rescaled, ONE_CHART_COLOURS, extremes, measuresFrom, onMonths, toggled, COMPARE_PANELS, MEASURE_COLOURS, PAGE_ORDER, changeLine, formatTick, formatValue, periodLabel, realPayGrowth, type Indicator } from "./economy";
import { calendarTicks, yearTicks } from "./charts/scale";

const indicator = (id: Indicator["id"], latest: number, previous: number | null, frequency: Indicator["frequency"] = "monthly"): Indicator => ({
  id,
  frequency,
  releasedOn: null,
  nextReleaseOn: null,
  latest: { period: "2026-11-01", value: latest },
  previous: previous === null ? null : { period: "2026-10-01", value: previous },
  yearAgo: null,
  history: [],
});

describe("economy wording", () => {
  it("quotes each measure the way it is usually quoted", () => {
    expect(formatValue("inflation", 3.6)).toBe("3.6%");
    expect(formatValue("inflation", 3)).toBe("3.0%");
    expect(formatValue("bankRate", 4)).toBe("4%");
    expect(formatValue("bankRate", 4.25)).toBe("4.25%");
    expect(formatValue("bankRate", 0.1)).toBe("0.1%");
    expect(formatValue("usdPerGbp", 1.2737)).toBe("$1.27");
    expect(formatValue("eurPerGbp", 1.1938)).toBe("€1.19");
    expect(formatValue("gdpGrowth", -0.3)).toBe("−0.3%");
  });

  it("says what stretch of time a figure covers", () => {
    expect(periodLabel("inflation", "2026-11-01")).toBe("November 2026");
    expect(periodLabel("bankRate", "2026-12-23")).toBe("23 Dec 2026");
    // Dated by the middle month of three.
    expect(periodLabel("unemployment", "2026-09-01")).toBe("Aug–Oct 2026");
    // Dated by the last month of three.
    expect(periodLabel("wageGrowth", "2026-10-01")).toBe("Aug–Oct 2026");
    expect(periodLabel("gdpGrowth", "2026-07-01")).toBe("Jul–Sep 2026");
    expect(periodLabel("unemployment", "2026-12-01")).toBe("Nov 2026–Jan 2027");
    expect(periodLabel("wageGrowth", "2026-01-01")).toBe("Nov 2025–Jan 2026");
  });

  it("compares a figure with the one before, as quoted", () => {
    expect(changeLine(indicator("inflation", 3.6, 3.5))).toBe("Up from 3.5% the month before");
    expect(changeLine(indicator("gdpGrowth", 0.5, 0.6, "quarterly"))).toBe("Down from 0.6% the quarter before");
    expect(changeLine(indicator("usdPerGbp", 1.2737, 1.2741, "daily"))).toBe("Unchanged from the day before");
    expect(changeLine(indicator("inflation", 3.6, null))).toBeNull();
  });

  it("says when Bank Rate last moved", () => {
    const rate = (history: [string, number][]) => ({
      ...indicator("bankRate", history.at(-1)![1], history.at(-2)?.[1] ?? null, "daily"),
      history: history.map(([period, value]) => ({ period, value })),
    });
    expect(changeLine(rate([["2026-11-04", 3.75], ["2026-11-05", 4], ["2026-11-06", 4]]))).toBe("Raised from 3.75% on 5 Nov 2026");
    expect(changeLine(rate([["2026-11-04", 4.25], ["2026-11-05", 4]]))).toBe("Cut from 4.25% on 5 Nov 2026");
    expect(changeLine(rate([["2026-11-04", 4], ["2026-11-05", 4]]))).toBe("Unchanged for as long as shown here");
  });

  it("keeps axis labels short", () => {
    expect(formatTick("gdpGrowth", -10)).toBe("−10%");
    expect(formatTick("inflation", 2.5)).toBe("2.5%");
    expect(formatTick("usdPerGbp", 1.3)).toBe("$1.30");
  });

  it("sets pay against prices", () => {
    expect(realPayGrowth({ wageGrowth: indicator("wageGrowth", 3.3, 3.7), inflation: indicator("inflation", 3.6, 3.6) })).toBe(-0.3);
    expect(realPayGrowth({ inflation: indicator("inflation", 3.6, 3.6) })).toBeNull();
  });

  it("labels a chart with a handful of years", () => {
    expect(yearTicks(Date.UTC(2024, 11, 23), Date.UTC(2026, 11, 23)).map((tick) => tick.label)).toEqual(["2025", "2026"]);
    const long = yearTicks(Date.UTC(2011, 10, 1), Date.UTC(2026, 10, 1)).map((tick) => tick.label);
    expect(long).toEqual(["2015", "2020", "2025"]);
  });
});

describe("history helpers", () => {
  it("finds the highest, lowest and average of a stretch", () => {
    const points = [
      { period: "2022-10-01", value: 11.1 },
      { period: "2015-09-01", value: -0.1 },
      { period: "2026-11-01", value: 3.6 },
      { period: "2015-10-01", value: -0.1 },
    ];
    expect(extremes(points)).toEqual({ highest: points[0], lowest: points[1], average: 3.625 });
    expect(extremes([])).toBeNull();
  });

  it("labels every third month on a short stretch and years on a long one", () => {
    expect(calendarTicks(Date.UTC(2025, 10, 1), Date.UTC(2026, 10, 1)).map((tick) => tick.label)).toEqual(["Jan 2026", "Apr 2026", "Jul 2026", "Oct 2026"]);
    expect(calendarTicks(Date.UTC(1975, 0, 2), Date.UTC(2026, 11, 23)).map((tick) => tick.label)).toEqual(["1980", "1990", "2000", "2010", "2020"]);
  });
});

describe("comparing measures", () => {
  it("reads the chosen measures from an address, in page order", () => {
    expect(measuresFrom("bankRate,nonsense,inflation,bankRate")).toEqual(["inflation", "bankRate"]);
    expect(measuresFrom(undefined)).toEqual(["inflation", "bankRate", "wageGrowth"]);
    expect(measuresFrom("nonsense")).toEqual(["inflation", "bankRate", "wageGrowth"]);
  });

  it("switches a measure on and off, but never the last one off", () => {
    expect(toggled(["inflation"], "gdpGrowth")).toEqual(["inflation", "gdpGrowth"]);
    expect(toggled(["inflation", "gdpGrowth"], "inflation")).toEqual(["gdpGrowth"]);
    expect(toggled(["gdpGrowth"], "gdpGrowth")).toEqual(["gdpGrowth"]);
  });

  it("puts every measure in one panel, with no colour used twice in a panel", () => {
    expect(COMPARE_PANELS.flatMap((panel) => panel.measures).sort()).toEqual([...PAGE_ORDER].sort());
    for (const panel of COMPARE_PANELS) {
      const colours = panel.measures.map((id) => MEASURE_COLOURS[id]);
      expect(new Set(colours).size).toBe(colours.length);
    }
  });

  it("lines measures up on shared months", () => {
    const { months, values } = onMonths([
      { id: "inflation", points: [{ period: "2026-02-01", value: 3 }, { period: "2026-03-01", value: 3.1 }] },
      { id: "bankRate", points: [{ period: "2026-01-30", value: 4 }, { period: "2026-03-02", value: 3.75 }, { period: "2026-03-20", value: 3.5 }] },
      { id: "gdpGrowth", points: [{ period: "2026-01-01", value: 0.2 }, { period: "2026-04-01", value: 0.3 }] },
    ]);
    expect(months).toEqual(["2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01"]);
    expect(values.inflation).toEqual([null, 3, 3.1, null]);
    // The last figure in a month stands for it.
    expect(values.bankRate).toEqual([4, null, 3.5, null]);
    expect(values.gdpGrowth).toEqual([0.2, null, null, 0.3]);
    expect(onMonths([])).toEqual({ months: [], values: {} });
  });
});

describe("one chart for every measure", () => {
  it("stretches a series from its lowest to its highest, and back", () => {
    const { values, back } = rescaled([null, 2, 4, 3]);
    expect(values).toEqual([null, 0, 100, 50]);
    expect(back(50)).toBe(3);
    expect(back(100)).toBe(4);
  });

  it("copes with a series that never moves, or is empty", () => {
    expect(rescaled([4, 4]).values).toEqual([50, 50]);
    expect(rescaled([4, 4]).back(50)).toBe(4);
    expect(rescaled([null]).values).toEqual([null]);
  });

  it("gives every measure its own colour", () => {
    expect(new Set(Object.values(ONE_CHART_COLOURS)).size).toBe(PAGE_ORDER.length);
  });
});
