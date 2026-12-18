import { INTERCONNECTORS, type DataOf, type Fuel, type generationUpdated } from "@britain-power/events";
import { z } from "zod";

/**
 * Elexon's "generation by fuel type" feed: one row per fuel every five minutes.
 * This file is the only place that knows Elexon's field names and codes.
 */
const FUELINST_URL =
  process.env.ELEXON_FUELINST_URL ?? "https://data.elexon.co.uk/bmrs/api/v1/datasets/FUELINST";
const REQUEST_TIMEOUT_MS = 20_000;

const responseSchema = z.object({
  data: z.array(
    z.object({
      startTime: z.iso.datetime(),
      fuelType: z.string(),
      generation: z.number(),
    }),
  ),
});
export type FuelInstRow = z.infer<typeof responseSchema>["data"][number];

export type Reading = DataOf<typeof generationUpdated>;

const FUEL_BY_CODE: Record<string, Fuel> = {
  WIND: "wind",
  CCGT: "gas",
  OCGT: "gas",
  NUCLEAR: "nuclear",
  BIOMASS: "biomass",
  NPSHYD: "hydro",
  PS: "pumpedStorage",
  COAL: "coal",
  OIL: "oil",
  OTHER: "other",
};

/** Elexon prefixes every undersea link's code with INT. */
const isInterconnector = (code: string) => code in INTERCONNECTORS || code.startsWith("INT");

export async function fetchFuelInst(from: Date, to: Date, signal?: AbortSignal): Promise<FuelInstRow[]> {
  const url = new URL(FUELINST_URL);
  url.searchParams.set("publishDateTimeFrom", from.toISOString());
  url.searchParams.set("publishDateTimeTo", to.toISOString());
  url.searchParams.set("format", "json");

  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetch(url, {
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  });
  if (!response.ok) throw new Error(`Elexon responded ${response.status}`);
  return responseSchema.parse(await response.json()).data;
}

/**
 * Group rows into one reading per timestamp, oldest first, translating
 * Elexon's codes into our own. Codes we do not recognise are counted as
 * "other" and reported through `onUnknownCode`, so the totals stay right.
 */
export function toReadings(rows: FuelInstRow[], onUnknownCode?: (code: string) => void): Reading[] {
  const byTime = new Map<string, { fuels: Map<Fuel, number>; links: Map<string, number> }>();

  for (const row of rows) {
    let reading = byTime.get(row.startTime);
    if (!reading) byTime.set(row.startTime, (reading = { fuels: new Map(), links: new Map() }));

    if (isInterconnector(row.fuelType)) {
      reading.links.set(row.fuelType, row.generation);
      continue;
    }
    let fuel = FUEL_BY_CODE[row.fuelType];
    if (!fuel) {
      onUnknownCode?.(row.fuelType);
      fuel = "other";
    }
    // Several codes can map to one fuel (CCGT and OCGT are both gas).
    reading.fuels.set(fuel, (reading.fuels.get(fuel) ?? 0) + row.generation);
  }

  return [...byTime]
    .filter(([, reading]) => reading.fuels.size > 0)
    .sort(([a], [b]) => Date.parse(a) - Date.parse(b))
    .map(([measuredAt, { fuels, links }]) => ({
      measuredAt: new Date(measuredAt).toISOString(),
      fuels: [...fuels].map(([fuel, mw]) => ({ fuel, mw })),
      interconnectors: [...links].map(([id, mw]) => ({ id, mw })),
    }));
}
