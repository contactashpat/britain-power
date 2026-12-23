/**
 * The countries whose electricity the site follows, beyond Britain:
 * reference data that the reader, the API and the map need to agree on.
 */
export interface EuropeCountry {
  /** Two-letter country code, used on the bus and in the database. */
  code: string;
  name: string;
  /** The country's number in the world map data the site draws from (ISO 3166-1 numeric). */
  mapId: string;
  /**
   * The electricity market zone whose price stands for the country. Several
   * countries are split into zones with different prices; `zoneNote` says
   * which one this is. Null where no price is read.
   */
  priceZone: string | null;
  zoneNote?: string;
}

export const EUROPE_COUNTRIES: EuropeCountry[] = [
  { code: "FR", name: "France", mapId: "250", priceZone: "FR" },
  { code: "DE", name: "Germany", mapId: "276", priceZone: "DE-LU" },
  { code: "ES", name: "Spain", mapId: "724", priceZone: "ES" },
  { code: "IT", name: "Italy", mapId: "380", priceZone: "IT-North", zoneNote: "northern Italy" },
  { code: "NL", name: "Netherlands", mapId: "528", priceZone: "NL" },
  { code: "BE", name: "Belgium", mapId: "056", priceZone: "BE" },
  { code: "IE", name: "Ireland", mapId: "372", priceZone: null },
  { code: "DK", name: "Denmark", mapId: "208", priceZone: "DK1", zoneNote: "western Denmark" },
  { code: "NO", name: "Norway", mapId: "578", priceZone: "NO2", zoneNote: "southern Norway" },
  { code: "SE", name: "Sweden", mapId: "752", priceZone: "SE3", zoneNote: "central Sweden" },
  { code: "PL", name: "Poland", mapId: "616", priceZone: "PL" },
  { code: "PT", name: "Portugal", mapId: "620", priceZone: "PT" },
];

/** Britain is drawn and compared alongside them, from the site's own figures. */
export const BRITAIN = { code: "GB", name: "Britain", mapId: "826" } as const;

export const countryByCode = new Map(EUROPE_COUNTRIES.map((country) => [country.code, country]));
