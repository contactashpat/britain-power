import type { LatestGeneration } from "@britain-power/api-contract";
import type { Fuel } from "@britain-power/events";

/**
 * What the page shows as one "source". Colour belongs to the source, not its
 * rank, so wind is the same colour whether it is first or fifth.
 */
const SOURCES = {
  wind: { label: "Wind", color: "#00a888" },
  gas: { label: "Gas", color: "#e76624" },
  nuclear: { label: "Nuclear", color: "#9887ef" },
  biomass: { label: "Biomass", color: "#0aac23" },
  hydro: { label: "Hydro", color: "#338ced" },
  pumpedStorage: { label: "Pumped storage", color: "#e24d8b" },
  imports: { label: "Imports", color: "#d28e05" },
  other: { label: "Other", color: "#8a8a8a" },
} as const;
type SourceKey = keyof typeof SOURCES;

/** Coal and oil are near zero on today's grid, so they are shown within Other. */
const SOURCE_BY_FUEL: Record<Fuel, SourceKey> = {
  wind: "wind",
  gas: "gas",
  nuclear: "nuclear",
  biomass: "biomass",
  hydro: "hydro",
  pumpedStorage: "pumpedStorage",
  coal: "other",
  oil: "other",
  other: "other",
};

export interface SourceShare {
  key: SourceKey;
  label: string;
  color: string;
  mw: number;
  /** Fraction of everything feeding the grid, 0 to 1. */
  share: number;
}

/**
 * Everything feeding the grid right now, largest first: each fuel's output
 * plus imports. Sources that are taking power (pumped storage while pumping)
 * are left out, because they are demand rather than supply.
 */
export function supplyMix(latest: LatestGeneration): SourceShare[] {
  const mw = new Map<SourceKey, number>();
  for (const { fuel, mw: value } of latest.fuels) {
    const key = SOURCE_BY_FUEL[fuel];
    mw.set(key, (mw.get(key) ?? 0) + value);
  }
  mw.set("imports", latest.totals.importMw);

  const feeding = [...mw].filter(([, value]) => value > 0);
  const total = feeding.reduce((sum, [, value]) => sum + value, 0);
  return feeding
    .map(([key, value]) => ({ key, ...SOURCES[key], mw: value, share: value / total }))
    .sort((a, b) => b.mw - a.mw);
}
