import type { LatestGeneration } from "@britain-power/api-contract";
import { formatPower } from "../format";
import { SOURCES, type SourceKey } from "../sources";
import map from "./map-data.json";

type Point = [number, number];
interface LinkGeometry {
  from: Point;
  to: Point;
  label: { dx: number; dy: number; anchor: "start" | "end" };
}
const LINKS = map.links as unknown as Record<string, LinkGeometry>;

export interface Station {
  name: string;
  fuel: SourceKey;
  capacityMw: number;
  x: number;
  y: number;
}
/** Britain's largest power stations and wind farms, biggest first. */
export const STATIONS = map.stations as Station[];
/** The kinds of station on the map, in the order the key lists them. */
const STATION_FUELS = (["wind", "gas", "nuclear", "biomass", "pumpedStorage"] as const).filter((fuel) =>
  STATIONS.some((station) => station.fuel === fuel),
);

/** A dot's area, not its width, grows with capacity. */
const stationRadius = (capacityMw: number) => 2 + Math.sqrt(capacityMw) / 9;

/** Below this a link is shown as idle rather than flowing. */
const IDLE_BELOW_MW = 5;

/**
 * Britain and its neighbours, with a dot per large power station and one
 * line per connected country. All links to a country are added together;
 * the tables list stations and links one by one.
 */
export function GridMap({ interconnectors }: { interconnectors: LatestGeneration["interconnectors"] }) {
  const mwByCountry = new Map<string, number>();
  for (const link of interconnectors) {
    mwByCountry.set(link.country, (mwByCountry.get(link.country) ?? 0) + link.mw);
  }

  return (
    <figure className="map">
      <svg viewBox={`0 0 ${map.width} ${map.height}`} role="img" aria-label="Map of Britain's largest power stations and of power flowing between Britain and its neighbours; both are listed in the tables below">
        <path className="neighbours" d={map.neighbours} />
        <path className="britain" d={map.britain} />
        {STATIONS.map((station) => (
          <circle
            key={station.name}
            className="station"
            cx={station.x}
            cy={station.y}
            r={stationRadius(station.capacityMw)}
            fill={SOURCES[station.fuel].color}
          >
            <title>
              {station.name} · {SOURCES[station.fuel].label} · {formatPower(station.capacityMw)}
            </title>
          </circle>
        ))}
        {Object.entries(LINKS).map(([country, { from, to, label }]) => {
          const mw = mwByCountry.get(country);
          if (mw === undefined) return null;
          const direction = Math.abs(mw) < IDLE_BELOW_MW ? "idle" : mw > 0 ? "in" : "out";
          // Drawn from where the power starts, so the dashes always travel along the path.
          const [start, end] = direction === "in" ? [to, from] : [from, to];
          return (
            <g key={country} className={`link ${direction}`}>
              <path
                className="flow"
                d={`M${start[0]},${start[1]}L${end[0]},${end[1]}`}
                strokeWidth={direction === "idle" ? 1 : 2 + Math.min(Math.abs(mw) / 500, 4)}
              />
              <circle cx={from[0]} cy={from[1]} r={3} />
              <circle cx={to[0]} cy={to[1]} r={3} />
              <text x={to[0] + label.dx} y={to[1] + label.dy} textAnchor={label.anchor}>
                <tspan className="place">{country}</tspan>
                <tspan className="amount" x={to[0] + label.dx} dy="1.25em">
                  {direction === "idle" ? "Idle" : `${formatPower(Math.abs(mw))} ${direction}`}
                </tspan>
              </text>
            </g>
          );
        })}
      </svg>
      <figcaption>
        {STATION_FUELS.map((fuel) => (
          <span key={fuel} className="key-item">
            <span className="swatch round" style={{ background: SOURCES[fuel].color }} />
            {SOURCES[fuel].label}
          </span>
        ))}
        <span className="key-item">
          <span className="key in" /> Importing
        </span>
        <span className="key-item">
          <span className="key out" /> Exporting
        </span>
        <span className="caption-note">
          Dots are power stations and wind farms of 300 MW or more; a bigger dot can produce more.
          Dashes move the way the power flows; thicker lines carry more.
        </span>
      </figcaption>
    </figure>
  );
}
