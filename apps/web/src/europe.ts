import type { EuropeLatest, LatestGeneration } from "@britain-power/api-contract";
import { EUROPE_SOURCES, LOW_CARBON_SOURCES, type EuropeSource, type Fuel } from "@britain-power/events";
import { SOURCES } from "./sources";

/**
 * How the Europe page words and colours each kind of source. The colours
 * are the power page's, so wind is the same green everywhere on the site;
 * coal, which Britain no longer burns, gets one of its own.
 */
export const EUROPE_KINDS: Record<EuropeSource, { label: string; color: string }> = {
  nuclear: SOURCES.nuclear,
  wind: SOURCES.wind,
  solar: SOURCES.solar,
  hydro: SOURCES.hydro,
  biomass: { label: "Biomass and other renewables", color: SOURCES.biomass.color },
  gas: SOURCES.gas,
  coal: { label: "Coal", color: "#a89060" },
  oil: { label: "Oil", color: "#8a8a8a" },
  other: SOURCES.other,
};
/** Left to right in a bar: the low-carbon kinds first, so their share reads off the left. */
export const BAR_ORDER: EuropeSource[] = ["nuclear", "hydro", "wind", "solar", "biomass", "gas", "coal", "oil", "other"];

export interface CountryMix {
  code: string;
  name: string;
  measuredAt: string;
  totalMw: number;
  /** Megawatts by kind. */
  sources: Record<EuropeSource, number>;
  /** Fraction of generation from nuclear and renewables, 0 to 1. */
  lowCarbon: number;
  biggest: EuropeSource;
  /** Positive is buying in. Null when not known. */
  netImportMw: number | null;
  /** In the country's own money: euros, or pounds for Britain. */
  price: { amount: number; currency: "€" | "£"; note: string | null } | null;
}

function mix(
  code: string,
  name: string,
  measuredAt: string,
  sources: Record<EuropeSource, number>,
  netImportMw: number | null,
  price: CountryMix["price"],
): CountryMix | null {
  const totalMw = EUROPE_SOURCES.reduce((sum, source) => sum + sources[source], 0);
  if (totalMw <= 0) return null;
  return {
    code,
    name,
    measuredAt,
    totalMw,
    sources,
    lowCarbon: LOW_CARBON_SOURCES.reduce((sum, source) => sum + sources[source], 0) / totalMw,
    biggest: EUROPE_SOURCES.reduce((best, source) => (sources[source] > sources[best] ? source : best)),
    netImportMw,
    price,
  };
}

/** The countries that have recent figures, cleanest first. */
export function countryMixes(europe: EuropeLatest, britain: CountryMix | null): CountryMix[] {
  const others = europe.countries.flatMap((country) => {
    if (!country.generation) return [];
    const one = mix(
      country.code,
      country.name,
      country.generation.measuredAt,
      country.generation.sources,
      country.generation.netImportMw,
      country.price && { amount: country.price.eurPerMwh, currency: "€", note: country.price.zoneNote },
    );
    return one ? [one] : [];
  });
  return [...others, ...(britain ? [britain] : [])].sort((a, b) => b.lowCarbon - a.lowCarbon);
}

const KIND_OF_FUEL: Record<Fuel, EuropeSource> = {
  wind: "wind",
  solar: "solar",
  gas: "gas",
  nuclear: "nuclear",
  biomass: "biomass",
  hydro: "hydro",
  pumpedStorage: "hydro",
  coal: "coal",
  oil: "oil",
  other: "other",
};

/** Britain in the same terms, from the site's own figures. */
export function britainMix(generation: LatestGeneration | null, gbpPerMwh: number | null): CountryMix | null {
  if (!generation) return null;
  const sources = Object.fromEntries(EUROPE_SOURCES.map((source) => [source, 0])) as Record<EuropeSource, number>;
  for (const { fuel, mw } of generation.fuels) sources[KIND_OF_FUEL[fuel]] += Math.max(mw, 0);
  return mix(
    "GB",
    "Britain",
    generation.measuredAt,
    sources,
    generation.totals.importMw - generation.totals.exportMw,
    gbpPerMwh === null ? null : { amount: gbpPerMwh, currency: "£", note: null },
  );
}

/** All the countries added together, as one mix. */
export function combined(mixes: CountryMix[]): { totalMw: number; sources: Record<EuropeSource, number>; lowCarbon: number } | null {
  const sources = Object.fromEntries(EUROPE_SOURCES.map((source) => [source, 0])) as Record<EuropeSource, number>;
  for (const each of mixes) for (const source of EUROPE_SOURCES) sources[source] += each.sources[source];
  const totalMw = EUROPE_SOURCES.reduce((sum, source) => sum + sources[source], 0);
  if (totalMw <= 0) return null;
  return { totalMw, sources, lowCarbon: LOW_CARBON_SOURCES.reduce((sum, source) => sum + sources[source], 0) / totalMw };
}

/**
 * Five steps of one colour for the low-carbon share: the more of a country's
 * electricity is low-carbon, the brighter it is drawn.
 */
export const SHADES = [
  { from: 0, label: "Under 20%", color: "#35504a" },
  { from: 0.2, label: "20–40%", color: "#22635a" },
  { from: 0.4, label: "40–60%", color: "#178a7a" },
  { from: 0.6, label: "60–80%", color: "#12b39b" },
  { from: 0.8, label: "Over 80%", color: "#55e6c8" },
] as const;
export const shadeOf = (lowCarbon: number) => SHADES.findLast((shade) => lowCarbon >= shade.from) ?? SHADES[0];

/** Below this a border is as good as idle: meters wobble around zero. */
const IDLE_MW = 50;

export interface BorderFlow {
  key: string;
  from: string;
  to: string;
  mw: number;
  measuredAt: string;
  /** The line to draw, in map units, from the sender towards the receiver. */
  line: { x1: number; y1: number; x2: number; y2: number; length: number };
}

/**
 * The borders with electricity moving across them, biggest first, each with
 * a line between the middles of its two countries. The line stops short of
 * both ends, so it doesn't run under the figure written on each country.
 */
export function borderFlows(flows: EuropeLatest["flows"], places: Record<string, { x: number; y: number }>, clearance = 15): BorderFlow[] {
  return flows
    .flatMap((flow) => {
      const [a, b] = [places[flow.from], places[flow.to]];
      if (!a || !b || flow.mw < IDLE_MW) return [];
      const full = Math.hypot(b.x - a.x, b.y - a.y);
      if (full === 0) return [];
      // Neighbours whose middles are close together still get a line worth seeing.
      const trim = Math.min(clearance, full * 0.3) / full;
      const [dx, dy] = [(b.x - a.x) * trim, (b.y - a.y) * trim];
      const line = { x1: a.x + dx, y1: a.y + dy, x2: b.x - dx, y2: b.y - dy, length: full * (1 - 2 * trim) };
      return [{ key: `${flow.from}-${flow.to}`, from: flow.from, to: flow.to, mw: flow.mw, measuredAt: flow.measuredAt, line }];
    })
    .sort((x, y) => y.mw - x.mw);
}

/** Dot width in screen pixels: bigger for a busier border, on a square-root scale so the dot's area follows the flow. */
export const flowDotPx = (mw: number) => Math.min(7, Math.max(2.5, 2.5 * Math.sqrt(mw / 500)));
