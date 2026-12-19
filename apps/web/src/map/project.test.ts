import { STATIONS } from "@britain-power/stations";
import { describe, expect, it } from "vitest";
import map from "./map-data.json";
import { project } from "./project";

describe("project", () => {
  it("puts every station where the build script's projection put it", () => {
    for (const station of STATIONS) {
      const built = map.stations.find((s) => s.id === station.id)!;
      const [x, y] = project(station.lon, station.lat);
      expect(Math.abs(x - built.x), station.name).toBeLessThan(0.1);
      expect(Math.abs(y - built.y), station.name).toBeLessThan(0.1);
    }
  });
});
