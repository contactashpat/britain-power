import type { GenerationHistory, LatestGeneration } from "@britain-power/api-contract";
import type { Fuel } from "@britain-power/events";

/**
 * What the page shows as one "source". Colour belongs to the source, not its
 * rank, so wind is the same colour whether it is first or fifth.
 */
export const SOURCES = {
  wind: { label: "Wind", color: "#00a888" },
  solar: { label: "Solar", color: "#eb6263" },
  gas: { label: "Gas", color: "#e76624" },
  nuclear: { label: "Nuclear", color: "#9887ef" },
  biomass: { label: "Biomass", color: "#0aac23" },
  hydro: { label: "Hydro", color: "#338ced" },
  pumpedStorage: { label: "Pumped storage", color: "#e24d8b" },
  imports: { label: "Imports", color: "#d28e05" },
  other: { label: "Other", color: "#8a8a8a" },
} as const;
export type SourceKey = keyof typeof SOURCES;

/** Coal and oil are near zero on today's grid, so they are shown within Other. */
const SOURCE_BY_FUEL: Record<Fuel, SourceKey> = {
  wind: "wind",
  solar: "solar",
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

/**
 * Bottom of the stack first. The order is chosen so that every pair of
 * neighbours stays distinguishable with colour-blind vision; changing it
 * means re-running the palette check.
 */
const STACK_ORDER: SourceKey[] = [
  "nuclear",
  "gas",
  "wind",
  "solar",
  "hydro",
  "biomass",
  "pumpedStorage",
  "imports",
  "other",
];

/**
 * The same sources over time, shaped for a stacked chart. Sources that never
 * supplied anything in the period are left out.
 */
export function supplyHistory(history: GenerationHistory) {
  const values = new Map<SourceKey, number[]>(STACK_ORDER.map((key) => [key, []]));
  for (const [i, point] of history.points.entries()) {
    for (const series of values.values()) series[i] = 0;
    for (const [fuel, mw] of Object.entries(point.fuels) as [Fuel, number][]) {
      values.get(SOURCE_BY_FUEL[fuel])![i]! += Math.max(mw, 0);
    }
    values.get("imports")![i] = point.importMw;
  }
  return {
    times: history.points.map((point) => Date.parse(point.measuredAt)),
    series: STACK_ORDER.map((key) => ({ key, ...SOURCES[key], values: values.get(key)! })).filter(
      (series) => series.values.some((value) => value > 0),
    ),
  };
}
