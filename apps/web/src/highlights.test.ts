import type { HighlightItem } from "@britain-power/api-contract";
import { describe, expect, it } from "vitest";
import { COUNTRY_NAMES } from "./economy-countries";
import { countryHighlightLines, highlightLine, highlightLines } from "./highlights";

const item = (about: Partial<HighlightItem>): HighlightItem => ({
  id: "x",
  system: "economy",
  country: "GB",
  indicator: "unemployment",
  frequency: "monthly",
  kind: "highest",
  period: "2026-09-01",
  value: 5.1,
  comparedWith: { period: "2021-03-01", value: 5.1 },
  historyFrom: "1971-03-01",
  noticedAt: "2026-12-28T10:00:00.000Z",
  ...about,
});

describe("highlightLine", () => {
  it("words a record with when the measure was last there", () => {
    expect(highlightLine(item({}))).toEqual({ id: "x", label: "Unemployment", place: null, line: "5.1% in Aug–Oct 2026, the highest since Feb–Apr 2021", href: "/economy/unemployment", country: "GB" });
  });

  it("says how far back the figures go when there is no earlier match", () => {
    expect(highlightLine(item({ kind: "lowest", comparedWith: null }))?.line).toBe("5.1% in Aug–Oct 2026, the lowest in figures going back to 1971");
  });

  it("words a rate change with what it was before", () => {
    const cut = item({ indicator: "bankRate", frequency: "daily", kind: "lowered", period: "2026-12-18", value: 3.75, comparedWith: { period: "2026-12-17", value: 4 } });
    expect(highlightLine(cut)).toMatchObject({ label: "Bank Rate", line: "Cut from 4% to 3.75% on 18 Dec 2026" });
  });

  it("names the country when it is not Britain, and links to the comparison", () => {
    const us = item({ country: "US", indicator: "giltYield10y", frequency: "daily", period: "2026-12-24", value: 5.04, comparedWith: { period: "2007-07-10", value: 5.05 } });
    expect(highlightLine(us)).toMatchObject({ label: "Cost of government borrowing", place: "US", href: "/economy/countries?with=US", line: "5.04% on 24 Dec 2026, the highest since 10 Jul 2007" });
  });

  it("words health and public money in their own terms", () => {
    expect(highlightLine(item({ system: "health", indicator: "fluAdmissions", frequency: "weekly", period: "2026-12-14", comparedWith: null, historyFrom: "2019-01-07" }))?.line).toBe("5.1 hospital admissions per 100,000 people in the week of 14 Dec 2026, the highest in figures going back to 2019");
    expect(highlightLine(item({ system: "finances", indicator: "borrowing", period: "2026-11-01", value: 119.9 }))?.line).toBe("£119.9 billion in the year to November 2026, the highest since the year to March 2021");
    expect(highlightLine(item({ system: "finances", indicator: "debtShare", period: "2026-11-01", value: 95.8 }))?.line).toBe("95.8% at the end of November 2026, the highest since the end of March 2021");
  });

  it("leaves out a measure it has no words for", () => {
    expect(highlightLine(item({ indicator: "somethingNew" }))).toBeNull();
    expect(highlightLines([item({ indicator: "somethingNew" }), item({ id: "a" }), item({ id: "b" })], 1).map((line) => line.id)).toEqual(["a"]);
  });
});

describe("the euro area's one interest rate", () => {
  const rise = (country: HighlightItem["country"]) =>
    item({ id: country, country, indicator: "bankRate", frequency: "daily", kind: "raised", period: "2026-12-23", value: 2.75, comparedWith: { period: "2026-12-22", value: 2.5 } });

  it("is told once, however many euro countries report it", () => {
    const lines = highlightLines([rise("DE"), rise("FR"), rise("IT"), rise("US")], 6);
    expect(lines.map((line) => line.place)).toEqual(["Euro area", "US"]);
    expect(lines[0]!.line).toBe("Raised from 2.5% to 2.75% on 23 Dec 2026");
  });

  it("leaves other measures from euro countries as they are", () => {
    expect(highlightLines([item({ country: "DE" }), item({ country: "FR" })], 6).map((line) => line.place)).toEqual(["Germany", "France"]);
  });
});

describe("the order of the lines", () => {
  it("puts Britain's first and keeps the order given within each group", () => {
    const lines = highlightLines([item({ id: "de", country: "DE" }), item({ id: "gb1" }), item({ id: "us", country: "US" }), item({ id: "gb2", indicator: "inflation" })], 3);
    expect(lines.map((line) => line.id)).toEqual(["gb1", "gb2", "de"]);
  });
});

describe("the lines for a page of chosen countries", () => {
  it("keeps the economy figures of those countries only, and names each one's place", () => {
    const lines = countryHighlightLines(
      [item({ id: "nl", country: "NL" }), item({ id: "gb" }), item({ id: "us", country: "US" }), item({ id: "rsv", system: "health", indicator: "rsvAdmissions" })],
      ["GB", "NL"],
      8,
    );
    expect(lines.map((line) => [line.id, line.place])).toEqual([["nl", "Netherlands"], ["gb", COUNTRY_NAMES.GB.short]]);
  });

  it("tells the euro's rate once, for whichever euro countries are shown", () => {
    const rise = (country: HighlightItem["country"]) =>
      item({ id: country, country, indicator: "bankRate", frequency: "daily", kind: "raised", period: "2026-12-23", value: 2.75, comparedWith: { period: "2026-12-22", value: 2.5 } });
    expect(countryHighlightLines([rise("DE"), rise("FR"), rise("IT")], ["GB", "FR", "IT"], 8).map((line) => line.place)).toEqual(["Euro area"]);
  });
});
