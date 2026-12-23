import type { GasLatest } from "@britain-power/api-contract";
import { useState } from "react";
import { useSize } from "../charts/useWidth";
import { formatMcm, GAS_GROUP_ORDER, GAS_SOURCES, isGasGroup } from "../gas";
import map from "./map-data.json";
import { dotSize, dotSpeed, gasRoutes, MOVING_FROM } from "./gas-routes";
import { MarkerLabel, type Marker } from "./MarkerLabel";
import { project } from "./project";

type Flows = NonNullable<GasLatest["flows"]>;

/** Screen pixels between one moving dot and the next. */
const DOT_GAP = 7;
/** The part of the map the gas story happens in: Britain, and the sea as far as the lines to Norway and the continent. */
const VIEW = (() => {
  const corners = [-9.3, -2, 5.3].flatMap((lon) => [49.75, 59.3].map((lat) => project(lon, lat)));
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  const [left, top] = [Math.max(Math.min(...xs), 0), Math.max(Math.min(...ys), 0)];
  return [left, top, Math.min(Math.max(...xs), map.width) - left, Math.min(Math.max(...ys), map.height) - top] as const;
})();

/** Narrower than this and the place names would crowd the map; pointing at a dot still names it. */
const LABELS_FROM_WIDTH = 430;

/** A dot's area, not its width, grows with the gas it is putting in. */
const radius = (mcmPerDay: number) => 3 + Math.sqrt(mcmPerDay) * 1.1;
const HIT_RADIUS = 9;

/**
 * Where gas is entering the national pipe network: a dot per entry point,
 * coloured by where its gas is from and sized by how much is flowing.
 * Entry points with nothing flowing are small and hollow.
 */
export function GasMap({ flows }: { flows: Flows }) {
  const { entries } = flows;
  const [active, setActive] = useState<Marker | null>(null);
  // The map is fitted inside its frame; `s` is how many map units one screen pixel covers.
  const [frame, size] = useSize<HTMLDivElement>({ width: VIEW[2], height: VIEW[3] });
  const s = Math.max(VIEW[2] / size.width, VIEW[3] / size.height);

  const markers = entries
    .flatMap((entry) => {
      if (!isGasGroup(entry.group)) return [];
      const [x, y] = project(entry.lon, entry.lat);
      const flowing = entry.mcmPerDay >= 0.05;
      return [
        {
          key: entry.id,
          x,
          y,
          radius: flowing ? radius(entry.mcmPerDay) : 3,
          title: entry.label,
          detail: flowing
            ? `${GAS_SOURCES[entry.group].label} · ${formatMcm(entry.mcmPerDay)} million m³ a day`
            : `${GAS_SOURCES[entry.group].label} · nothing flowing`,
          color: GAS_SOURCES[entry.group].color,
          flowing,
        },
      ];
    })
    // Largest first, so smaller dots are drawn on top of the ones they overlap.
    .sort((a, b) => b.radius - a.radius);
  const shown = new Set(entries.map((entry) => entry.group));
  const { routes, labels } = gasRoutes(flows);
  const line = (points: [number, number][]) =>
    points.map(([lon, lat], index) => `${index ? "L" : "M"}${project(lon, lat).map((n) => n.toFixed(1)).join(",")}`).join("");

  return (
    <figure className="map gas-map">
      <div className="map-frame" ref={frame}>
        <svg
          viewBox={VIEW.join(" ")}
          role="group"
          aria-label="Map of gas moving into, across and out of Britain; the same figures are in the table of entry points"
          style={{ "--s": s } as React.CSSProperties}
        >
          <path className="neighbours" d={map.neighbours} />
          <path className="britain" d={map.britain} />
          {routes.map((route) => (
            <path key={route.id} className={`pipe${route.shipping ? " shipping" : ""}`} d={line(route.points)} />
          ))}
          {routes
            .filter((route) => route.flow >= MOVING_FROM)
            .map((route) => (
              <path
                key={route.id}
                className="pipe-flow"
                d={line(route.points)}
                style={
                  {
                    "--color": route.color,
                    "--gap": `${DOT_GAP * s}px`,
                    "--dot": `${dotSize(route.flow) * s}px`,
                    "--time": `${(DOT_GAP / dotSpeed(route.flow)).toFixed(2)}s`,
                  } as React.CSSProperties
                }
              />
            ))}
          {markers.map((marker) => (
            <circle
              key={marker.key}
              className={`entry${marker.flowing ? "" : " idle"}${marker.key === active?.key ? " active" : ""}`}
              cx={marker.x}
              cy={marker.y}
              r={marker.radius * s}
              style={{ "--color": marker.color } as React.CSSProperties}
            />
          ))}
          {markers.map((marker) => (
            <circle
              key={marker.key}
              className="map-target"
              cx={marker.x}
              cy={marker.y}
              r={Math.max(marker.radius, HIT_RADIUS) * s}
              tabIndex={0}
              role="img"
              aria-label={`${marker.title}, ${marker.detail}`}
              onPointerEnter={() => setActive(marker)}
              onPointerLeave={() => setActive((current) => (current?.key === marker.key ? null : current))}
              onFocus={() => setActive(marker)}
              onBlur={() => setActive((current) => (current?.key === marker.key ? null : current))}
            />
          ))}
          {size.width >= LABELS_FROM_WIDTH &&
            labels.map((label) => {
              const [x, y] = project(...label.at);
              const dx = (label.side === "right" ? 12 : -12) * s;
              return (
                <text key={label.id} className="pipe-label" x={x + dx} y={y} textAnchor={label.side === "right" ? "start" : "end"}>
                  <tspan>{label.name}</tspan>
                  {label.flow !== null && (
                    <tspan className="amount" x={x + dx} dy="1.2em" style={{ "--color": label.color } as React.CSSProperties}>
                      {label.flow < MOVING_FROM ? "idle" : `${formatMcm(label.flow)}${label.out ? " out" : ""}`}
                    </tspan>
                  )}
                </text>
              );
            })}
          {active && <MarkerLabel marker={active} s={s} viewBox={[...VIEW]} />}
        </svg>
      </div>
      <figcaption>
        {GAS_GROUP_ORDER.filter((group) => shown.has(group)).map((group) => (
          <span key={group} className="key-item">
            <span className="swatch round" style={{ background: GAS_SOURCES[group].color }} /> {GAS_SOURCES[group].label}
          </span>
        ))}
        <span className="key-item">
          <span className="swatch round hollow" /> Nothing flowing
        </span>
        <span className="key-note">
          Million m³ a day. Dots move the way the gas travels, faster where there is more. Pipelines are simplified.
        </span>
      </figcaption>
    </figure>
  );
}
