import type { Fuel } from "@britain-power/events";
import list from "./stations.json" with { type: "json" };

/**
 * Britain's largest power stations and wind farms, 300 MW and above:
 * reference data that several services and the page need to agree on.
 *
 * The list is curated by hand in stations.json. Positions and groupings came
 * from the open Power Station Dictionary (github.com/OSUKED), capacities and
 * unit codes from Elexon's register of generating units, with closed
 * stations removed and wind farms built since then added at approximate
 * positions.
 */
export interface Station {
  /** Stable identifier, used on the bus and in the database. */
  id: string;
  name: string;
  fuel: Fuel;
  /** The most it can produce, in megawatts. */
  capacityMw: number;
  lon: number;
  lat: number;
  /** Elexon's codes for the generating units that make up the station. */
  units: string[];
}

export const STATIONS = list as Station[];
