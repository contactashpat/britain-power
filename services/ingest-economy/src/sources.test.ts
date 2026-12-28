import { economyIndicatorUpdated } from "@britain-power/events";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { OnsAnswer } from "@britain-power/ons";
import { inChunks, ONS_SERIES, toBankUpdates, toOnsUpdate } from "./sources.ts";

// Real answers, saved on 25 December 2026 and cut down to their last few years.
const read = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const valid = (data: unknown) => economyIndicatorUpdated.schema.shape.data.safeParse(data).success;
const series = (indicator: string) => ONS_SERIES.find((each) => each.indicator === indicator)!;

describe("toOnsUpdate", () => {
  const cpi = JSON.parse(read("ons-cpi.json")) as OnsAnswer;
  const gdp = JSON.parse(read("ons-gdpq.json")) as OnsAnswer;

  it("reads a real monthly answer", () => {
    const update = toOnsUpdate(series("inflation"), cpi, "2000-01-01")!;
    expect(valid(update)).toBe(true);
    expect(update.points.at(-1)).toEqual({ period: "2026-11-01", value: 3.6 });
    expect(update).toMatchObject({ frequency: "monthly", releasedOn: "2026-12-16", nextReleaseOn: "2027-01-20" });
  });

  it("reads a real quarterly answer, dating each quarter by its first day", () => {
    const update = toOnsUpdate(series("gdpGrowth"), gdp, "2000-01-01")!;
    expect(valid(update)).toBe(true);
    expect(update.points.at(-1)).toEqual({ period: "2026-07-01", value: 0.6 });
  });

  it("keeps only what is asked for, oldest first", () => {
    const update = toOnsUpdate(series("inflation"), cpi, "2026-06-01")!;
    expect(update.points.map((point) => point.period)).toEqual(["2026-06-01", "2026-07-01", "2026-08-01", "2026-09-01", "2026-10-01", "2026-11-01"]);
  });

  it("copes with blanks, odd dates and no announced release", () => {
    const answer: OnsAnswer = {
      description: { nextRelease: "To be announced" },
      months: [
        { date: "2026 OCT", value: "" },
        { date: "sometime", value: "1" },
        { date: "2026 NOV", value: "-0.1" },
      ],
      quarters: [],
    };
    expect(toOnsUpdate(series("inflation"), answer, "2000-01-01")).toMatchObject({
      releasedOn: null,
      nextReleaseOn: null,
      points: [{ period: "2026-11-01", value: -0.1 }],
    });
    expect(toOnsUpdate(series("inflation"), { ...answer, months: [] }, "2000-01-01")).toBeNull();
  });
});

describe("toBankUpdates", () => {
  const updates = toBankUpdates(read("boe.csv"));
  const of = (indicator: string) => updates.find((update) => update.indicator === indicator)!;

  it("reads a real table into one update per series", () => {
    expect(updates.every(valid)).toBe(true);
    expect(updates.map((update) => update.indicator).sort()).toEqual(["bankRate", "eurPerGbp", "giltYield10y", "usdPerGbp"]);
    expect(of("bankRate").points.at(-1)).toEqual({ period: "2026-12-23", value: 4 });
    expect(of("usdPerGbp").points.at(-1)).toEqual({ period: "2026-12-23", value: 1.2737 });
  });

  it("skips the days a series has no figure for", () => {
    // Bond yields arrive later than exchange rates.
    expect(of("giltYield10y").points.length).toBeLessThan(of("usdPerGbp").points.length);
    expect(of("giltYield10y").points.at(-1)!.period < "2026-12-23").toBe(true);
  });

  it("refuses a page that is not the table", () => {
    expect(() => toBankUpdates("<html>Sorry</html>")).toThrow();
  });
});

describe("inChunks", () => {
  const points = [1, 2, 3, 4, 5].map((day) => ({ period: `2026-01-0${day}`, value: day }));
  const update = { country: "GB" as const, indicator: "bankRate" as const, frequency: "daily" as const, releasedOn: null, nextReleaseOn: null, points };

  it("splits a long series, oldest first, losing nothing", () => {
    const chunks = inChunks(update, 2);
    expect(chunks.map((chunk) => chunk.points.length)).toEqual([2, 2, 1]);
    expect(chunks.flatMap((chunk) => chunk.points)).toEqual(points);
    expect(chunks.every((chunk) => valid(chunk))).toBe(true);
  });

  it("leaves a short one whole", () => {
    expect(inChunks(update, 10)).toEqual([update]);
  });
});
