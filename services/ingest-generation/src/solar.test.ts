import { solarUpdated } from "@britain-power/events";
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/pvlive.json" with { type: "json" };
import { solarVersion, toSolar } from "./solar.ts";

describe("toSolar", () => {
  it("turns a real response into contract-valid readings, oldest first", () => {
    const readings = toSolar(fixture);
    expect(readings).toHaveLength(fixture.data.length);
    for (const reading of readings) solarUpdated.schema.shape.data.parse(reading);
    const times = readings.map((r) => Date.parse(r.periodStart));
    expect(times).toEqual([...times].sort((a, b) => a - b));
  });

  it("labels a period by its start, where the feed gives its end", () => {
    const meta = ["gsp_id", "datetime_gmt", "generation_mw"];
    expect(toSolar({ meta, data: [[0, "2026-06-01T12:30:00Z", 9000]] })).toEqual([
      { periodStart: "2026-06-01T12:00:00.000Z", mw: 9000 },
    ]);
  });

  it("skips periods with no estimate and floors negatives at zero", () => {
    const meta = ["gsp_id", "datetime_gmt", "generation_mw"];
    const readings = toSolar({
      meta,
      data: [
        [0, "2026-06-01T04:00:00Z", null],
        [0, "2026-06-01T04:30:00Z", -0.2],
      ],
    });
    expect(readings).toEqual([{ periodStart: "2026-06-01T04:00:00.000Z", mw: 0 }]);
  });

  it("fails loudly if the columns are renamed", () => {
    expect(() => toSolar({ meta: ["gsp_id", "when", "mw"], data: [] })).toThrow(/columns changed/);
  });

  it("gives a revised estimate a new version", () => {
    const periodStart = "2026-06-01T12:00:00.000Z";
    expect(solarVersion({ periodStart, mw: 9000 })).not.toBe(solarVersion({ periodStart, mw: 9100 }));
  });
});
