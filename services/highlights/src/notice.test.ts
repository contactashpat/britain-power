import { describe, expect, it } from "vitest";
import { notice, type Point, type Series } from "./notice.ts";

const TODAY = "2026-12-28";

/** Monthly figures ending in November 2026, oldest first. */
function monthly(values: number[]): Point[] {
  return values.map((value, index) => {
    const month = new Date(Date.UTC(2026, 10 - (values.length - 1 - index), 1));
    return { period: month.toISOString().slice(0, 10), value };
  });
}

const series = (points: Point[], about: Partial<Series> = {}): Series => ({ system: "economy", country: "GB", indicator: "unemployment", frequency: "monthly", points, ...about });

/** Ten years of a flat 4, then whatever is given. */
const after = (...tail: number[]) => monthly([...Array<number>(120).fill(4), ...tail]);

describe("notice", () => {
  it("says nothing about a figure that is not unusual", () => {
    expect(notice(series(after(4.2, 4.1)), TODAY)).toEqual([]);
  });

  it("notices the highest figure for at least five years, and when it was last that high", () => {
    const points = monthly([5.5, ...Array<number>(70).fill(4), 5.1]);
    expect(notice(series(points), TODAY)).toEqual([
      {
        id: "economy:GB:unemployment:highest:2026-11-01",
        system: "economy",
        country: "GB",
        indicator: "unemployment",
        frequency: "monthly",
        kind: "highest",
        period: "2026-11-01",
        value: 5.1,
        comparedWith: points[0],
        historyFrom: points[0]!.period,
      },
    ]);
  });

  it("does not call it a record when it was this high within five years", () => {
    expect(notice(series(monthly([...Array<number>(100).fill(4), 5.2, ...Array<number>(30).fill(4), 5.1])), TODAY)).toEqual([]);
  });

  it("stops at a figure that only matches the newest", () => {
    expect(notice(series(after(5, 4, 5)), TODAY)).toEqual([]);
  });

  it("notices a record over all the figures held, when they go back far enough", () => {
    const [found] = notice(series(after(3.5)), TODAY);
    expect(found).toMatchObject({ kind: "lowest", value: 3.5, comparedWith: null, historyFrom: "2016-11-01" });
  });

  it("claims no record from a short history", () => {
    expect(notice(series(monthly([4, 4, 4, 9])), TODAY)).toEqual([]);
  });

  it("ignores old figures being loaded", () => {
    const old = after(9).map((point) => ({ ...point, period: `${Number(point.period.slice(0, 4)) - 2}${point.period.slice(4)}` }));
    expect(notice(series(old), TODAY)).toEqual([]);
  });

  it("gives a daily measure one record highlight a month", () => {
    const days = (count: number, last: number) =>
      Array.from({ length: count }, (_, index) => ({ period: new Date(Date.UTC(2026, 11, 24) - (count - 1 - index) * 86_400_000).toISOString().slice(0, 10), value: index === count - 1 ? last : 4 }));
    const [found] = notice(series(days(2200, 5), { indicator: "giltYield10y", frequency: "daily" }), TODAY);
    expect(found).toMatchObject({ id: "economy:GB:giltYield10y:highest:2026-12", period: "2026-12-24" });
  });

  it("reports no records for money that only ever grows", () => {
    expect(notice(series(after(9), { system: "finances", indicator: "receipts" }), TODAY)).toEqual([]);
    expect(notice(series(after(9), { system: "finances", indicator: "borrowing" }), TODAY)).toHaveLength(1);
  });

  describe("a rate set by decision", () => {
    const rate = (points: Point[]) => series(points, { indicator: "bankRate", frequency: "daily" });
    const day = (date: string, value: number) => ({ period: date, value });

    it("is noticed when it changes, with what it was before", () => {
      const points = [day("2026-11-05", 4), day("2026-12-17", 4), day("2026-12-18", 3.75), day("2026-12-24", 3.75)];
      expect(notice(rate(points), TODAY)).toEqual([
        {
          id: "economy:GB:bankRate:lowered:2026-12-18",
          system: "economy",
          country: "GB",
          indicator: "bankRate",
          frequency: "daily",
          kind: "lowered",
          period: "2026-12-18",
          value: 3.75,
          comparedWith: points[1],
          historyFrom: "2026-11-05",
        },
      ]);
    });

    it("stops being news after six weeks", () => {
      expect(notice(rate([day("2026-10-01", 4), day("2026-10-02", 4.25), day("2026-12-24", 4.25)]), TODAY)).toEqual([]);
    });

    it("is not reported as a record while it stays put", () => {
      expect(notice(rate([day("2015-01-01", 0.5), day("2015-01-02", 5), day("2026-12-24", 5)]), TODAY)).toEqual([]);
    });
  });
});
