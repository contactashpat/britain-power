import list from "./entry-points.json" with { type: "json" };

/**
 * Where gas enters Britain's national pipe network: reference data that the
 * reader, the API and the site need to agree on. Curated by hand in
 * entry-points.json; positions are approximate.
 */
export const GAS_GROUPS = {
  northSea: "UK North Sea",
  norway: "Norway",
  lng: "Tankers (LNG)",
  continent: "Belgium and the Netherlands",
  storage: "Out of storage",
} as const;
export type GasGroup = keyof typeof GAS_GROUPS;

export interface GasEntryPoint {
  /** Stable identifier, used on the bus and in the database. */
  id: string;
  /** What National Gas calls it in its live flows file. */
  feedName: string;
  label: string;
  /**
   * Where its gas comes from. St Fergus also lands some Norwegian gas, which
   * the feed does not separate, so "Norway" is an undercount.
   */
  group: GasGroup;
  lon: number;
  lat: number;
}

export const GAS_ENTRY_POINTS = list as GasEntryPoint[];
