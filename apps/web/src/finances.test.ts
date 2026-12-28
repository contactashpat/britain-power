import { FINANCES_INDICATORS } from "@britain-power/events";
import { describe, expect, it } from "vitest";
import { changeLine, COMPARE_PANELS, FINANCES_KIT, formatTick, formatValue, MEASURE_COLOURS, ONE_CHART_COLOURS, PAGE_ORDER, periodLabel, shareOf, type Indicator } from "./finances";
import { FINANCES_EVENTS } from "./finances-events";

const indicator = (id: Indicator["id"], value: number, yearAgo: number | null, period = "2026-11-01"): Indicator => ({
  id,
  frequency: "monthly",
  releasedOn: null,
  nextReleaseOn: null,
  latest: { period, value },
  previous: null,
  yearAgo: yearAgo === null ? null : { period: "2025-11-01", value: yearAgo },
  history: [],
});

describe("how figures are written", () => {
  it("writes money in billions, and trillions once it gets there", () => {
    expect(formatValue("borrowing", 119.9)).toBe("£119.9 billion");
    expect(formatValue("receipts", 1279.5)).toBe("£1.28 trillion");
    expect(formatValue("debt", 3063.5)).toBe("£3.06 trillion");
    expect(formatValue("borrowing", -24.2)).toBe("−£24.2 billion");
    expect(formatValue("debtShare", 95.8)).toBe("95.8%");
  });

  it("keeps axis labels short", () => {
    expect(formatTick("spending", 1500)).toBe("1,500");
    expect(formatTick("borrowing", -50)).toBe("−50");
    expect(formatTick("debtShare", 100)).toBe("100%");
  });

  it("says what stretch a figure covers", () => {
    expect(periodLabel("borrowing", "2026-11-01")).toBe("the year to November 2026");
    expect(periodLabel("debt", "2026-11-01")).toBe("end of November 2026");
  });

  it("compares with a year earlier", () => {
    expect(changeLine(indicator("borrowing", 119.9, 156.5))).toBe("Down from £156.5 billion a year earlier");
    expect(changeLine(indicator("debtShare", 95.8, 94.5))).toBe("Up from 94.5% a year earlier");
    expect(changeLine(indicator("vat", 218, 218.04))).toBe("Unchanged from a year earlier");
    expect(changeLine(indicator("vat", 218, null))).toBeNull();
  });

  it("works out a share only for the same month", () => {
    expect(shareOf(indicator("vat", 218, null), indicator("receipts", 1279.5, null))).toBeCloseTo(0.17, 2);
    expect(shareOf(indicator("vat", 218, null, "2026-10-01"), indicator("receipts", 1279.5, null))).toBeNull();
    expect(shareOf(undefined, indicator("receipts", 1279.5, null))).toBeNull();
  });
});

describe("the kit", () => {
  const every = [...FINANCES_INDICATORS].sort();

  it("covers every measure once, everywhere", () => {
    expect([...PAGE_ORDER].sort()).toEqual(every);
    expect(COMPARE_PANELS.flatMap((panel) => panel.measures).sort()).toEqual(every);
    expect(new Set(Object.values(ONE_CHART_COLOURS)).size).toBe(every.length);
  });

  it("never mixes units or repeats a colour within a chart", () => {
    for (const panel of COMPARE_PANELS) {
      expect(new Set(panel.measures.map(FINANCES_KIT.unitOf)).size).toBe(1);
      expect(new Set(panel.measures.map((id) => MEASURE_COLOURS[id])).size).toBe(panel.measures.length);
    }
  });

  it("lists events oldest first, on measures that exist", () => {
    const dates = FINANCES_EVENTS.map((event) => event.date);
    expect(dates).toEqual([...dates].sort());
    for (const event of FINANCES_EVENTS) for (const measure of event.measures) expect(FINANCES_INDICATORS).toContain(measure);
  });
});
