import type { Fuel } from "@britain-power/events";
import list from "./stations.json" with { type: "json" };
import windFarmUnits from "./wind-farm-units.json" with { type: "json" };
import windFarms from "./wind-farms.json" with { type: "json" };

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

/**
 * Every other working wind farm in Great Britain, mostly too small to report
 * its output to the grid one by one. Built by scripts/build-wind-farms.ts
 * from the government's Renewable Energy Planning Database, which contains
 * public sector information licensed under the Open Government Licence v3.0.
 */
export interface WindFarm {
  name: string;
  capacityMw: number;
  lon: number;
  lat: number;
  offshore?: boolean;
  /** Set, with `units`, for a farm that does report to the grid. */
  id?: string;
  /** Elexon's codes for its generating units. */
  units?: string[];
}

/**
 * Which of those farms report to the grid after all, by name, with their
 * unit codes. Matched by hand against Elexon's register of generating units
 * in wind-farm-units.json, which is kept apart so that rebuilding the list
 * of farms does not lose it. A farm whose name changes there drops out here.
 */
const UNITS: Record<string, string[]> = windFarmUnits;
const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const WIND_FARMS = (windFarms as WindFarm[]).map((farm) => (UNITS[farm.name] ? { ...farm, id: `farm-${slug(farm.name)}`, units: UNITS[farm.name] } : farm));

/** A smaller wind farm that reports to the grid. */
export type MeteredWindFarm = WindFarm & { id: string; units: string[] };
export const METERED_WIND_FARMS = WIND_FARMS.filter((farm): farm is MeteredWindFarm => farm.id !== undefined);

/** Everything whose output can be read from the grid's feeds: the large stations and those farms. */
export const METERED: { id: string; units: string[] }[] = [...STATIONS, ...METERED_WIND_FARMS];
