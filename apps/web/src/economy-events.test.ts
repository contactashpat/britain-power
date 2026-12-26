import { ECONOMY_INDICATORS } from "@britain-power/events";
import { describe, expect, it } from "vitest";
import { eventsFor, HISTORIC_EVENTS } from "./economy-events";

describe("historic events", () => {
  it("are real days, oldest first, each on at least one known measure", () => {
    const dates = HISTORIC_EVENTS.map((event) => event.date);
    expect(dates).toEqual([...dates].sort());
    for (const event of HISTORIC_EVENTS) {
      expect(new Date(`${event.date}T00:00:00Z`).toISOString().slice(0, 10)).toBe(event.date);
      expect(event.measures.length).toBeGreaterThan(0);
      expect(event.measures.every((measure) => ECONOMY_INDICATORS.includes(measure))).toBe(true);
      expect(event.label.length).toBeLessThanOrEqual(45);
    }
  });

  it("are picked by measure and stretch", () => {
    expect(eventsFor("eurPerGbp", "2016-01-01", "2020-12-31").map((event) => event.label)).toEqual(["Vote to leave the EU", "First Covid lockdown"]);
    expect(eventsFor("inflation", "2030-01-01", "2031-01-01")).toEqual([]);
  });
});
