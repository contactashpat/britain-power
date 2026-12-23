import type { DataOf, weatherObserved } from "@britain-power/events";
import { z } from "zod";
import type { Place } from "./places.ts";

/**
 * Open-Meteo (CC BY 4.0, free for non-commercial use without a key): the
 * current weather at any set of points in one request, from national weather
 * services' models. This file is the only place that knows its field names.
 */
const API = process.env.OPEN_METEO_URL ?? "https://api.open-meteo.com";
const REQUEST_TIMEOUT_MS = 30_000;

const currentSchema = z.object({
  current: z.object({
    /** "2026-12-22T20:30", in GMT because we ask for it. */
    time: z.string(),
    temperature_2m: z.number(),
    wind_speed_10m: z.number(),
    wind_gusts_10m: z.number().nullish(),
    precipitation: z.number(),
    weather_code: z.number(),
  }),
});
/** One place is answered as an object, several as a list. */
const answerSchema = z.union([z.array(currentSchema), currentSchema.transform((one) => [one])]);
export type OpenMeteoAnswer = z.infer<typeof answerSchema>;

export async function fetchCurrent(places: Place[], signal?: AbortSignal): Promise<OpenMeteoAnswer> {
  const query = new URLSearchParams({
    latitude: places.map((place) => place.lat).join(","),
    longitude: places.map((place) => place.lon).join(","),
    current: "temperature_2m,wind_speed_10m,wind_gusts_10m,precipitation,weather_code",
    wind_speed_unit: "mph",
    timezone: "GMT",
  });
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetch(`${API}/v1/forecast?${query}`, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.ok) throw new Error(`Open-Meteo responded ${response.status}`);
  return answerSchema.parse(await response.json());
}

/** The answers come back in the order the places were asked for, and that is all that ties them together. */
export function toObservation(places: Place[], answer: OpenMeteoAnswer): DataOf<typeof weatherObserved> {
  if (answer.length !== places.length) {
    throw new Error(`asked Open-Meteo about ${places.length} places and got ${answer.length} answers`);
  }
  const times = answer.map(({ current }) => new Date(`${current.time}:00Z`).toISOString());
  return {
    measuredAt: times.reduce((newest, time) => (time > newest ? time : newest)),
    places: places.map((place, index) => {
      const { current } = answer[index]!;
      return {
        ...place,
        temperatureC: current.temperature_2m,
        windMph: Math.max(0, current.wind_speed_10m),
        gustMph: current.wind_gusts_10m == null ? null : Math.max(0, current.wind_gusts_10m),
        rainMm: Math.max(0, current.precipitation),
        code: Math.max(0, Math.round(current.weather_code)),
      };
    }),
  };
}
