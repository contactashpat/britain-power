import type { LatestGeneration, StationOutput } from "@britain-power/api-contract";
import { useState } from "react";
import { formatMw, formatPower } from "../format";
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
  id: string;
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

/** Dots are small, so the area that responds to the pointer is at least this big. */
const HIT_RADIUS = 9;

/** Below this a link is shown as idle rather than flowing. */
const IDLE_BELOW_MW = 5;

/**
 * Britain and its neighbours, with a dot per large power station and one
 * line per connected country, and beneath it the stations as a table. The
 * buttons above choose which types of station both show. All links to a
 * country are added together; the page lists them one by one.
 */
export function GridMap({
  interconnectors,
  stations: output,
}: {
  interconnectors: LatestGeneration["interconnectors"];
  stations: StationOutput;
}) {
  const outputMw = new Map(output.stations.map((station) => [station.id, station.mw]));
  const mwByCountry = new Map<string, number>();
  for (const link of interconnectors) {
    mwByCountry.set(link.country, (mwByCountry.get(link.country) ?? 0) + link.mw);
  }

  // The station under the pointer, or focused with the keyboard.
  const [active, setActive] = useState<Station | null>(null);
  // Station types switched off with the filter buttons. All are shown to begin with.
  const [hidden, setHidden] = useState<ReadonlySet<SourceKey>>(new Set());
  const stations = STATIONS.filter((station) => !hidden.has(station.fuel));
  const toggle = (fuel: SourceKey) => {
    const next = new Set(hidden);
    if (!next.delete(fuel)) next.add(fuel);
    setHidden(next);
    setActive(null);
  };

  return (
    <figure className="map">
      <div className="filters" role="group" aria-label="Show power stations of these types">
        {STATION_FUELS.map((fuel) => (
          <button key={fuel} type="button" aria-pressed={!hidden.has(fuel)} onClick={() => toggle(fuel)}>
            <span className="swatch round" style={{ background: SOURCES[fuel].color }} />
            {SOURCES[fuel].label}
            <span className="count">{STATIONS.filter((station) => station.fuel === fuel).length}</span>
          </button>
        ))}
        {hidden.size > 0 && (
          <button type="button" className="reset" onClick={() => setHidden(new Set())}>
            Show all
          </button>
        )}
      </div>
      <svg viewBox={`0 0 ${map.width} ${map.height}`} role="img" aria-label="Map of Britain's largest power stations and of power flowing between Britain and its neighbours; both are listed in the tables below">
        <path className="neighbours" d={map.neighbours} />
        <path className="britain" d={map.britain} />
        {stations.map((station) => (
          <circle
            key={station.name}
            className={`station${station === active ? " active" : ""}`}
            cx={station.x}
            cy={station.y}
            r={stationRadius(station.capacityMw)}
            fill={SOURCES[station.fuel].color}
          />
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
        {/* Above the links, so a dot under a line can still be reached. Smallest last, so it wins an overlap. */}
        {stations.map((station) => (
          <circle
            key={station.name}
            className="station-target"
            cx={station.x}
            cy={station.y}
            r={Math.max(stationRadius(station.capacityMw), HIT_RADIUS)}
            tabIndex={0}
            role="img"
            aria-label={`${station.name}, ${SOURCES[station.fuel].label}, ${formatPower(station.capacityMw)}`}
            onPointerEnter={() => setActive(station)}
            onPointerLeave={() => setActive((current) => (current === station ? null : current))}
            onFocus={() => setActive(station)}
            onBlur={() => setActive((current) => (current === station ? null : current))}
          />
        ))}
        {active && <StationLabel station={active} mw={outputMw.get(active.id) ?? null} />}
      </svg>
      <figcaption>
        <span className="key-item">
          <span className="key in" /> Importing
        </span>
        <span className="key-item">
          <span className="key out" /> Exporting
        </span>
        <span className="caption-note">
          Dots are power stations and wind farms of 300 MW or more; a bigger dot can produce more. Point at one for its name and what it plans to be producing now.
          Dashes move the way the power flows; thicker lines carry more.
        </span>
      </figcaption>
      <details className="stations">
        <summary>
          List the {stations.length} power stations {hidden.size > 0 ? "shown" : "on the map"}
        </summary>
        <table>
          <thead>
            <tr>
              <th scope="col">Station</th>
              <th scope="col">Type</th>
              <th scope="col" className="num">Can produce, MW</th>
            </tr>
          </thead>
          <tbody>
            {stations.map((station) => (
              <tr key={station.name}>
                <th scope="row">
                  <span className="swatch" style={{ background: SOURCES[station.fuel].color }} />
                  {station.name}
                </th>
                <td>{SOURCES[station.fuel].label}</td>
                <td className="num">{formatMw(station.capacityMw)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="note">
          Capacity is the most each can produce; what each is producing now is in the table
          further down. Positions of the newest offshore wind farms are approximate.
        </p>
      </details>
    </figure>
  );
}

/** Roughly how wide one character of the 13px label is; SVG cannot size a box to its text. */
const LABEL_CHAR_WIDTH = 7.2;

/** A station's name and size on a plate beside its dot, on whichever side has room. */
function StationLabel({ station, mw }: { station: Station; mw: number | null }) {
  const making =
    mw === null ? "" : mw < 0 ? `pumping ${formatPower(-mw)} · ` : `${formatPower(mw)} of `;
  const detail = `${SOURCES[station.fuel].label} · ${making}${formatPower(station.capacityMw)}`;
  const width = Math.max(station.name.length, detail.length) * LABEL_CHAR_WIDTH + 16;
  const gap = stationRadius(station.capacityMw) + 6;
  const onLeft = station.x + gap + width > map.width;
  const left = onLeft ? station.x - gap - width : station.x + gap;
  const top = Math.min(Math.max(station.y - 20, 2), map.height - 42);
  return (
    <g className="station-label">
      <rect x={left} y={top} width={width} height={40} rx={4} />
      <text x={left + 8} y={top + 16}>
        <tspan className="place">{station.name}</tspan>
        <tspan className="amount" x={left + 8} dy="1.25em">
          {detail}
        </tspan>
      </text>
    </g>
  );
}
