import type { LatestGeneration } from "@britain-power/api-contract";
import { formatPower } from "../format";
import map from "./map-data.json";

type Point = [number, number];
interface LinkGeometry {
  from: Point;
  to: Point;
  label: { dx: number; dy: number; anchor: "start" | "end" };
}
const LINKS = map.links as unknown as Record<string, LinkGeometry>;

/** Below this a link is shown as idle rather than flowing. */
const IDLE_BELOW_MW = 5;

/**
 * Britain and its neighbours, with one line per connected country. All links
 * to a country are added together; the table lists them one by one.
 */
export function GridMap({ interconnectors }: { interconnectors: LatestGeneration["interconnectors"] }) {
  const mwByCountry = new Map<string, number>();
  for (const link of interconnectors) {
    mwByCountry.set(link.country, (mwByCountry.get(link.country) ?? 0) + link.mw);
  }

  return (
    <figure className="map">
      <svg viewBox={`0 0 ${map.width} ${map.height}`} role="img" aria-label="Map of power flowing between Britain and its neighbours; figures are in the table below">
        <path className="neighbours" d={map.neighbours} />
        <path className="britain" d={map.britain} />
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
        <span className="key in" /> Importing
        <span className="key out" /> Exporting
        <span className="caption-note">Dashes move the way the power flows; thicker lines carry more.</span>
      </figcaption>
    </figure>
  );
}
