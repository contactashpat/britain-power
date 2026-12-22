import type { GasLatest } from "@britain-power/api-contract";
import { useState } from "react";
import { useSize } from "../charts/useWidth";
import { formatMcm, GAS_GROUP_ORDER, GAS_SOURCES, isGasGroup } from "../gas";
import map from "./map-data.json";
import { MarkerLabel, type Marker } from "./MarkerLabel";
import { project } from "./project";

type Entry = NonNullable<GasLatest["flows"]>["entries"][number];

/** A dot's area, not its width, grows with the gas it is putting in. */
const radius = (mcmPerDay: number) => 3 + Math.sqrt(mcmPerDay) * 1.1;
const HIT_RADIUS = 9;

/**
 * Where gas is entering the national pipe network: a dot per entry point,
 * coloured by where its gas is from and sized by how much is flowing.
 * Entry points with nothing flowing are small and hollow.
 */
export function GasMap({ entries }: { entries: Entry[] }) {
  const [active, setActive] = useState<Marker | null>(null);
  // The map is fitted inside its frame; `s` is how many map units one screen pixel covers.
  const [frame, size] = useSize<HTMLDivElement>({ width: map.width, height: map.height });
  const s = Math.max(map.width / size.width, map.height / size.height);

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

  return (
    <figure className="map gas-map">
      <div className="map-frame" ref={frame}>
        <svg
          viewBox={`0 0 ${map.width} ${map.height}`}
          role="group"
          aria-label="Map of where gas is entering Britain's pipe network; the same figures are in the table of entry points"
          style={{ "--s": s } as React.CSSProperties}
        >
          <path className="neighbours" d={map.neighbours} />
          <path className="britain" d={map.britain} />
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
          {active && <MarkerLabel marker={active} s={s} viewBox={[0, 0, map.width, map.height]} />}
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
      </figcaption>
    </figure>
  );
}
