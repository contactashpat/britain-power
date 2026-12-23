import { describe, expect, it } from "vitest";
import { extremes, formatDegrees, weatherWords, type WeatherPlace } from "./weather";

const place = (name: string, temperatureC: number, gustMph: number | null = 5): WeatherPlace => ({
  id: name, name, lon: 0, lat: 52, temperatureC, windMph: 3, gustMph, rainMm: 0, code: 3,
});

describe("weather wording", () => {
  it("puts weather codes into words", () => {
    expect([0, 3, 45, 51, 61, 63, 65, 75, 81, 95, 99].map(weatherWords)).toEqual([
      "Clear", "Overcast", "Fog", "Drizzle", "Light rain", "Rain", "Heavy rain", "Heavy snow", "Showers", "Thunderstorm", "Thunderstorm with hail",
    ]);
    expect(weatherWords(120)).toBe("Unknown");
  });

  it("writes temperatures as whole degrees", () => {
    expect(formatDegrees(6.8)).toBe("7");
    expect(formatDegrees(-2.6)).toBe("−3");
    expect(formatDegrees(-0.2)).toBe("0");
  });

  it("finds the coldest, warmest and windiest places", () => {
    const found = extremes([place("A", 5), place("B", -1, 30), place("C", 9, null)]);
    expect(found && [found.coldest.name, found.warmest.name, found.windiest.name]).toEqual(["B", "C", "B"]);
    expect(extremes([])).toBeNull();
  });
});
