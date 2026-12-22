import { outageSchema } from "@britain-power/events";
import { describe, expect, it } from "vitest";
import fixture from "./fixtures/ukpn-live-faults.json" with { type: "json" };
import { fromLondonTime } from "@britain-power/service-kit";
import { toOutages, type UkpnRecord } from "./ukpn.ts";

const record = (overrides: Partial<UkpnRecord>): UkpnRecord => ({
  incidentreference: "INCD-1",
  powercuttype: "Unplanned",
  receiveddate: "2026-12-19T00:59:00",
  planneddate: null,
  estimatedrestorationdate: null,
  nocustomeraffected: 12,
  noplannedcustomers: 0,
  postcodesaffected: "N15 4, N17 9",
  geopoint: { lon: -0.07, lat: 51.58 },
  ...overrides,
});

describe("toOutages", () => {
  it("turns a real response into contract-valid cuts, leaving out restored ones", () => {
    const records = fixture.results as UkpnRecord[];
    const outages = toOutages(records);
    expect(outages).toHaveLength(records.filter((r) => r.powercuttype !== "Restored").length);
    expect(outages.length).toBeGreaterThan(0);
    for (const outage of outages) outageSchema.parse(outage);
  });

  it("gives only the postcode district, and reads times as UK clock time", () => {
    expect(toOutages([record({})])).toEqual([
      {
        id: "INCD-1",
        kind: "unplanned",
        startedAt: "2026-12-19T00:59:00.000Z",
        estimatedRestoreAt: null,
        customers: 12,
        area: "N15 4",
        position: { lon: -0.07, lat: 51.58 },
      },
    ]);
  });

  it("counts a planned cut's customers and start from the planned fields", () => {
    const [outage] = toOutages([
      record({ powercuttype: "Planned", planneddate: "2026-12-20T09:00:00", nocustomeraffected: 0, noplannedcustomers: 40 }),
    ]);
    expect(outage).toMatchObject({ kind: "planned", customers: 40, startedAt: "2026-12-20T09:00:00.000Z" });
  });

  it("keeps a cut with no position", () => {
    expect(toOutages([record({ geopoint: null })])[0]?.position).toBeNull();
  });
});

describe("fromLondonTime", () => {
  it("allows for summer time", () => {
    expect(fromLondonTime("2026-06-01T14:30:00")).toBe("2026-06-01T13:30:00.000Z");
    expect(fromLondonTime("2026-12-19T01:01:55.517")).toBe("2026-12-19T01:01:55.517Z");
  });

  it("gives null for nothing or nonsense", () => {
    expect(fromLondonTime(null)).toBeNull();
    expect(fromLondonTime("soon")).toBeNull();
  });
});
