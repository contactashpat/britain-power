import { describe, expect, it } from "vitest";
import { fixtureName } from "./fixture-name.ts";
import { shifted, trimmed } from "./stand-in-api.ts";

describe("fixtureName", () => {
  it("names a recording after the address", () => {
    expect(fixtureName("/v1/generation/history?hours=24")).toBe("generation.history.hours-24.json");
  });
  it("uses one recording for every stretch, and Britain's when no country is named", () => {
    expect(fixtureName("/v1/economy/history?indicator=bankRate&from=2011-12-01")).toBe("economy.history.country-GB.indicator-bankRate.json");
    expect(fixtureName("/v1/economy/history?indicator=bankRate&country=DE")).toBe("economy.history.country-DE.indicator-bankRate.json");
  });
  it("refuses an address that would name a file outside the folder", () => {
    expect(() => fixtureName("/v1/economy/latest?country=../../secret")).toThrow();
  });
});

describe("shifted", () => {
  it("moves moments forward and leaves calendar days alone", () => {
    const text = '{"measuredAt":"2026-12-30T10:55:00.000Z","period":"2026-11-01"}';
    expect(shifted(text, 3)).toBe('{"measuredAt":"2027-01-02T10:55:00.000Z","period":"2026-11-01"}');
    expect(shifted(text, 0)).toBe(text);
  });
});

describe("trimmed", () => {
  const history = JSON.stringify({ id: "bankRate", points: [{ period: "2019-01-01" }, { period: "2022-01-01" }] });
  it("keeps the figures on or after the day asked for", () => {
    expect(JSON.parse(trimmed(history, "2022-01-01")).points).toEqual([{ period: "2022-01-01" }]);
  });
  it("leaves the answer alone when no day is given or it has no figures to trim", () => {
    expect(trimmed(history, null)).toBe(history);
    expect(trimmed('{"services":[]}', "2022-01-01")).toBe('{"services":[]}');
  });
});
