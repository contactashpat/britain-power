import { describe, expect, it } from "vitest";
import { turnSeconds } from "./spin";

describe("turnSeconds", () => {
  it("stands still with no reading or almost no output", () => {
    expect(turnSeconds(null, 1000)).toBeNull();
    expect(turnSeconds(0, 1000)).toBeNull();
    expect(turnSeconds(10, 1000)).toBeNull();
  });

  it("turns faster the nearer the farm is to full output", () => {
    const [light, half, full] = [turnSeconds(100, 1000)!, turnSeconds(500, 1000)!, turnSeconds(1000, 1000)!];
    expect(light).toBeGreaterThan(half);
    expect(half).toBeGreaterThan(full);
    expect(full).toBeCloseTo(1.6, 5);
  });

  it("goes no faster when output is above the listed capacity", () => {
    expect(turnSeconds(1300, 1000)).toBe(turnSeconds(1000, 1000));
  });
});
