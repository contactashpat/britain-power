import { z } from "zod";
import { defineEvent } from "./envelope.ts";

/**
 * The weather at a handful of places across the UK, all at one moment. Each
 * place carries its own name and position, so nothing else has to know the list.
 */
export const weatherObserved = defineEvent(
  "weather.observed",
  z.object({
    measuredAt: z.iso.datetime(),
    places: z
      .array(
        z.object({
          id: z.string(),
          name: z.string(),
          lon: z.number(),
          lat: z.number(),
          temperatureC: z.number(),
          windMph: z.number().nonnegative(),
          gustMph: z.number().nonnegative().nullable(),
          /** Millimetres in the 15 minutes before the reading. */
          rainMm: z.number().nonnegative(),
          /** The World Meteorological Organization's code for the kind of weather: 0 clear, 61 rain, 71 snow and so on. */
          code: z.number().int().nonnegative(),
        }),
      )
      .min(1),
  }),
  { durable: true },
);

/** Least serious first: yellow is "be aware", amber "be prepared", red "take action". */
export const WEATHER_WARNING_LEVELS = ["yellow", "amber", "red"] as const;
export type WeatherWarningLevel = (typeof WEATHER_WARNING_LEVELS)[number];

export const weatherWarningSchema = z.object({
  id: z.string(),
  level: z.enum(WEATHER_WARNING_LEVELS),
  /** "Yellow warning of rain affecting South West England", in the forecaster's words. */
  title: z.string(),
  detail: z.string().nullable(),
  link: z.url().nullable(),
});
export type WeatherWarning = z.infer<typeof weatherWarningSchema>;

/** Every severe weather warning in force or forecast, as one list that replaces the one before. */
export const weatherWarningsUpdated = defineEvent(
  "weather.warnings.updated",
  z.object({ observedAt: z.iso.datetime(), warnings: z.array(weatherWarningSchema) }),
  { durable: true },
);
