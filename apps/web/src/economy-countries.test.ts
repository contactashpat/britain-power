import type { EconomyLatest } from "@britain-power/api-contract";
import type { Country, EconomyIndicator } from "@britain-power/events";
import { describe, expect, it } from "vitest";
import { aligned, COUNTRY_COLOURS, countriesFrom, MOST_COUNTRIES, OTHER_COUNTRIES, countryPeriod, latestLine, SHARED_MEASURES, toggledCountry, withParam } from "./economy-countries";

const latest = (country: Country, id: EconomyIndicator, period: string, value: number): EconomyLatest => ({
  country,
  indicators: [{ id, frequency: "monthly", releasedOn: null, nextReleaseOn: null, latest: { period, value }, previous: null, yearAgo: null, history: [] }],
});

describe("two countries, side by side", () => {
  it("names each measure once", () => {
    expect(new Set(SHARED_MEASURES.map((measure) => measure.id)).size).toBe(SHARED_MEASURES.length);
  });

  it("says what stretch each country's figure covers", () => {
    // Britain's unemployment figure is a three-month average; America's is one month.
    expect(countryPeriod("GB", "unemployment", "2026-09-01")).toBe("Aug–Oct 2026");
    expect(countryPeriod("US", "unemployment", "2026-11-01")).toBe("November 2026");
    expect(countryPeriod("US", "inflation", "2026-11-01")).toBe("November 2026");
    // Germany's pay figure is for a whole quarter.
    expect(countryPeriod("DE", "wageGrowth", "2026-07-01")).toBe("Jul–Sep 2026");
    expect(countryPeriod("DE", "unemployment", "2026-10-01")).toBe("October 2026");
    // France's borrowing cost is a monthly average, where the others are for a day.
    expect(countryPeriod("FR", "giltYield10y", "2026-11-01")).toBe("November 2026");
  });

  it("writes the newest figure, or nothing when there is none", () => {
    expect(latestLine("US", "unemployment", latest("US", "unemployment", "2026-11-01", 4))).toBe("4.0% · November 2026");
    expect(latestLine("US", "inflation", latest("US", "unemployment", "2026-11-01", 4))).toBeNull();
    expect(latestLine("US", "inflation", null)).toBeNull();
  });

  it("reads the countries to show from the address, and shows the usual three when none is named", () => {
    expect(countriesFrom("DE")).toEqual(["DE"]);
    expect(countriesFrom("DE,US,XX")).toEqual(["US", "DE"]);
    expect(countriesFrom("NO,SE,DK")).toEqual(["SE", "DK", "NO"]);
    // More than fit: the first few in page order.
    expect(countriesFrom(OTHER_COUNTRIES.join(","))).toHaveLength(MOST_COUNTRIES);
    expect(countriesFrom(undefined)).toEqual(["US", "DE", "FR"]);
    expect(countriesFrom("GB")).toEqual(["US", "DE", "FR"]);
  });

  it("switches a country on or off, but never the last one", () => {
    expect(toggledCountry(["US", "DE"], "US")).toEqual(["DE"]);
    expect(toggledCountry(["DE", "FR"], "US")).toEqual(["US", "DE", "FR"]);
    expect(toggledCountry(["DE"], "DE")).toEqual(["DE"]);
  });

  it("won't switch on one more than fit, but still lets one be switched off", () => {
    const full = OTHER_COUNTRIES.slice(0, MOST_COUNTRIES);
    expect(toggledCountry(full, "NO")).toEqual(full);
    expect(toggledCountry(full, full[0]!)).toEqual(full.slice(1));
  });

  it("gives every country its own colour and a note for every measure", () => {
    expect(new Set(Object.values(COUNTRY_COLOURS)).size).toBe(OTHER_COUNTRIES.length + 1);
    for (const measure of SHARED_MEASURES) for (const country of OTHER_COUNTRIES) expect(measure.caveats[country], `${measure.id} ${country}`).toEqual(expect.any(String));
    expect(SHARED_MEASURES.find((measure) => measure.id === "wageGrowth")!.caveats.NL).toBe("The Netherlands' is hourly pay in businesses for a whole quarter, from 2000.");
  });

  it("keeps the address short when the usual countries are shown", () => {
    expect(withParam(["US", "DE", "FR"])).toEqual({});
    expect(withParam(["US", "DE"])).toEqual({ with: "US,DE" });
    expect(withParam(["DE"])).toEqual({ with: "DE" });
  });

  it("puts every series on the same months", () => {
    const { months, valuesOf } = aligned([
      { country: "GB", id: "inflation", points: [{ period: "2026-09-01", value: 3.8 }, { period: "2026-11-01", value: 3.6 }] },
      { country: "US", id: "inflation", points: [{ period: "2026-10-01", value: 3 }] },
    ]);
    expect(months).toEqual(["2026-09-01", "2026-10-01", "2026-11-01"]);
    expect(valuesOf("GB", "inflation")).toEqual([3.8, null, 3.6]);
    expect(valuesOf("US", "inflation")).toEqual([null, 3, null]);
    expect(valuesOf("US", "bankRate")).toBeNull();
  });
});
