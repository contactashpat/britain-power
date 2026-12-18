import { describe, expect, it } from "vitest";
import { retryDelay } from "./poll.ts";

describe("retryDelay", () => {
  it("starts at ten seconds and doubles", () => {
    expect([1, 2, 3, 4].map((n) => retryDelay(n, 0.5))).toEqual([10_000, 20_000, 40_000, 80_000]);
  });

  it("never waits longer than ten minutes, plus jitter", () => {
    expect(retryDelay(30, 0.5)).toBe(600_000);
    expect(retryDelay(30, 1)).toBe(720_000);
  });

  it("varies by up to a fifth either way", () => {
    expect(retryDelay(1, 0)).toBe(8_000);
    expect(retryDelay(1, 1)).toBe(12_000);
  });
});
