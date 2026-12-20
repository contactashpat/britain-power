import { describe, expect, it } from "vitest";
import { osgbToLonLat } from "./osgb.ts";

describe("osgbToLonLat", () => {
  it("places well-known landmarks", () => {
    // Grid references and positions as published for each landmark.
    const tower = osgbToLonLat(533600, 180500); // Tower of London, TQ 336 805
    expect(tower.lat).toBeCloseTo(51.508, 2);
    expect(tower.lon).toBeCloseTo(-0.076, 2);

    const castle = osgbToLonLat(325100, 673500); // Edinburgh Castle, NT 251 735
    expect(castle.lat).toBeCloseTo(55.949, 2);
    expect(castle.lon).toBeCloseTo(-3.2, 2);
  });

  it("matches the Ordnance Survey's worked example", () => {
    // Caister water tower: E 651409.903, N 313177.270.
    const { lon, lat } = osgbToLonLat(651409.903, 313177.27);
    expect(lat).toBeCloseTo(52.6580, 3);
    expect(lon).toBeCloseTo(1.7161, 3);
  });
});
