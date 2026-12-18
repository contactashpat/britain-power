import { describe, expect, it } from "vitest";
import { createEvent, parseEvent, serviceHeartbeat } from "./index.ts";

const data = {
  service: "test",
  instanceId: crypto.randomUUID(),
  startedAt: new Date().toISOString(),
  uptimeSeconds: 1,
};

describe("event envelope", () => {
  it("round-trips through JSON", () => {
    const event = createEvent(serviceHeartbeat, "test", data);
    expect(parseEvent(serviceHeartbeat, JSON.stringify(event))).toEqual(event);
    expect(serviceHeartbeat.subject).toBe("power.service.heartbeat");
  });

  it("rejects data that breaks the contract", () => {
    expect(() =>
      createEvent(serviceHeartbeat, "test", { ...data, uptimeSeconds: -1 }),
    ).toThrow();
  });

  it("rejects an event of a different type", () => {
    const event = createEvent(serviceHeartbeat, "test", data);
    const other = JSON.stringify({ ...event, type: "generation.updated" });
    expect(() => parseEvent(serviceHeartbeat, other)).toThrow();
  });
});
