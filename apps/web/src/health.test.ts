import { HEALTH_INDICATORS } from "@britain-power/events";
import { describe, expect, it } from "vitest";
import { HEALTH_EVENTS } from "./health-events";
import { eventsBetween } from "./measures";
import { COMPARE_PANELS, HEALTH_KIT, MEASURE_COLOURS, ONE_CHART_COLOURS, changeLine, formatStandard, formatTick, formatValue, indicatorsById, meetsStandard, PAGE_ORDER, periodLabel, WORDING, type Indicator } from "./health";

const indicator = (id: Indicator["id"], latest: number, previous: number | null = null): Indicator => ({
  id,
  frequency: "monthly",
  latest: { period: "2026-11-01", value: latest },
  previous: previous === null ? null : { period: "2026-10-01", value: previous },
  yearAgo: null,
  history: [],
});

describe("health wording", () => {
  it("covers every measure once", () => {
    expect([...PAGE_ORDER].sort()).toEqual(Object.keys(WORDING).sort());
  });

  it("writes each kind of figure as people say it", () => {
    expect(formatValue("aeWithinFourHours", 73)).toBe("73.0%");
    expect(formatValue("aeTwelveHourWaits", 62535)).toBe("62,535");
    expect(formatValue("ambulanceCategory1", 8.2)).toBe("8 min 12 s");
    expect(formatValue("ambulanceCategory2", 18)).toBe("18 min");
    expect(formatValue("waitingList", 7.397)).toBe("7.40 million");
    expect(formatValue("fluAdmissions", 12.6)).toBe("12.6");
  });

  it("keeps axis labels short", () => {
    expect(formatTick("aeWithinFourHours", 60)).toBe("60%");
    expect(formatTick("aeTwelveHourWaits", 40000)).toBe("40k");
    expect(formatTick("aeTwelveHourWaits", 500)).toBe("500");
    expect(formatTick("ambulanceCategory2", 30)).toBe("30");
    expect(formatTick("waitingList", 7.5)).toBe("7.5m");
  });

  it("names the stretch of time a figure covers", () => {
    expect(periodLabel("monthly", "2026-11-01")).toBe("November 2026");
    expect(periodLabel("weekly", "2026-12-14")).toBe("week of 14 Dec 2026");
    expect(periodLabel("daily", "2026-12-21")).toBe("21 Dec 2026");
  });
});

describe("standards", () => {
  it("knows which way each standard runs", () => {
    expect(meetsStandard(indicator("aeWithinFourHours", 73))).toBe(false);
    expect(meetsStandard(indicator("aeWithinFourHours", 95))).toBe(true);
    expect(meetsStandard(indicator("ambulanceCategory2", 36.85))).toBe(false);
    expect(meetsStandard(indicator("ambulanceCategory1", 6.9))).toBe(true);
    expect(meetsStandard(indicator("waitingList", 7.4))).toBeNull();
  });

  it("quotes a standard in the measure's own unit", () => {
    expect(formatStandard("treatedWithin18Weeks")).toBe("92%");
    expect(formatStandard("ambulanceCategory2")).toBe("18 min");
    expect(formatStandard("fluAdmissions")).toBeNull();
  });
});

describe("changeLine", () => {
  it("compares with the figure before, as quoted", () => {
    expect(changeLine(indicator("aeWithinFourHours", 73, 74.2))).toBe("Down from 74.2% the month before");
    expect(changeLine(indicator("waitingList", 7.397, 7.376))).toBe("Up from 7.38 million the month before");
    expect(changeLine(indicator("waitingList", 7.397, 7.399))).toBe("Unchanged from the month before");
    expect(changeLine(indicator("waitingList", 7.397))).toBeNull();
  });

  it("compares a daily measure with a week earlier", () => {
    const days = [1, 2, 3, 4, 5, 6, 7, 8].map((day) => ({ period: `2026-12-${String(day).padStart(2, "0")}`, value: day }));
    const daily: Indicator = { id: "covidPositivity", frequency: "daily", latest: days[7]!, previous: days[6]!, yearAgo: null, history: days };
    expect(changeLine(daily)).toBe("Up from 1.0% a week before");
    expect(changeLine({ ...daily, history: [] })).toBeNull();
  });

  it("finds measures by name", () => {
    expect(indicatorsById({ indicators: [indicator("waitingList", 7.4)] }).waitingList?.latest.value).toBe(7.4);
  });
});

describe("comparing health measures", () => {
  it("puts every measure in one panel, with no colour used twice in a panel", () => {
    expect(COMPARE_PANELS.flatMap((panel) => panel.measures).sort()).toEqual([...PAGE_ORDER].sort());
    for (const panel of COMPARE_PANELS) {
      const colours = panel.measures.map((id) => MEASURE_COLOURS[id]);
      expect(new Set(colours).size).toBe(colours.length);
      // Measures only share a chart when they are written in the same unit.
      expect(new Set(panel.measures.map(HEALTH_KIT.unitOf)).size).toBe(1);
    }
    expect(new Set(Object.values(ONE_CHART_COLOURS)).size).toBe(PAGE_ORDER.length);
  });

  it("names a weekly figure by its week in the shared pages", () => {
    expect(HEALTH_KIT.periodLabel("fluAdmissions", "weekly", "2026-12-14")).toBe("week of 14 Dec 2026");
  });
});

describe("health events", () => {
  it("are real days, oldest first, each on at least one known measure", () => {
    const dates = HEALTH_EVENTS.map((event) => event.date);
    expect(dates).toEqual([...dates].sort());
    for (const event of HEALTH_EVENTS) {
      expect(new Date(`${event.date}T00:00:00Z`).toISOString().slice(0, 10)).toBe(event.date);
      expect(event.measures.length).toBeGreaterThan(0);
      expect(event.measures.every((measure) => HEALTH_INDICATORS.includes(measure))).toBe(true);
      expect(event.label.length).toBeLessThanOrEqual(45);
    }
  });

  it("are picked by measure and stretch", () => {
    expect(eventsBetween(HEALTH_EVENTS, ["waitingList"], "2023-01-01", "2026-12-31").map((event) => event.label)).toEqual([
      "Junior doctors begin strikes",
      "Junior doctors accept a pay deal",
    ]);
    expect(eventsBetween(HEALTH_EVENTS, ["covidPositivity"], "2030-01-01", "2031-01-01")).toEqual([]);
  });
});
