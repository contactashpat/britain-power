import type { WeatherLatest } from "@britain-power/api-contract";

export type WeatherPlace = WeatherLatest["places"][number];

/** The World Meteorological Organization's weather codes, in plain words. Codes run in families, so ranges do. */
const KINDS: [upTo: number, words: string][] = [
  [0, "Clear"],
  [1, "Mostly clear"],
  [2, "Partly cloudy"],
  [3, "Overcast"],
  [48, "Fog"],
  [55, "Drizzle"],
  [57, "Freezing drizzle"],
  [61, "Light rain"],
  [63, "Rain"],
  [65, "Heavy rain"],
  [67, "Freezing rain"],
  [71, "Light snow"],
  [73, "Snow"],
  [77, "Heavy snow"],
  [80, "Light showers"],
  [81, "Showers"],
  [82, "Heavy showers"],
  [86, "Snow showers"],
  [95, "Thunderstorm"],
  [99, "Thunderstorm with hail"],
];
export const weatherWords = (code: number) => KINDS.find(([upTo]) => code <= upTo)?.[1] ?? "Unknown";

const degrees = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
/** Whole degrees, with a real minus sign and never "-0". */
export const formatDegrees = (celsius: number) => degrees.format(Math.round(celsius) || 0).replace("-", "−");
export const formatMph = (mph: number) => degrees.format(mph);

/** The coldest and warmest places, for one sentence. Null when there are no readings. */
export function extremes(places: WeatherPlace[]): { coldest: WeatherPlace; warmest: WeatherPlace; windiest: WeatherPlace } | null {
  const first = places[0];
  if (!first) return null;
  const pick = (better: (a: WeatherPlace, b: WeatherPlace) => boolean) =>
    places.reduce((best, place) => (better(place, best) ? place : best), first);
  return {
    coldest: pick((a, b) => a.temperatureC < b.temperatureC),
    warmest: pick((a, b) => a.temperatureC > b.temperatureC),
    windiest: pick((a, b) => (a.gustMph ?? a.windMph) > (b.gustMph ?? b.windMph)),
  };
}

/** Colours for the Met Office's three warning levels, shared with the flood warnings' scale. */
export const WARNING_COLORS = { yellow: "#f0d000", amber: "#e8742a", red: "#d6336c" } as const;
