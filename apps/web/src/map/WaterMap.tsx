import type { WaterLatest } from "@britain-power/api-contract";
import { memo, useState } from "react";
import { useSize } from "../charts/useWidth";
import { FLOODS, formatMetres, outsideBy, riverName, RIVERS } from "../water";
import map from "./map-data.json";
import { MarkerLabel, type Marker } from "./MarkerLabel";
import { project } from "./project";

const HIT_RADIUS = 8;
/** Half the width of a flood mark, in screen pixels. */
const FLOOD_SIZE = 7;

interface Mark extends Marker {
  kind: "flood" | "river";
  color: string;
}

/** The part of the map England fills, with a little room around it, as an SVG viewBox. */
const ENGLAND = (() => {
  const corners = [-6.3, -2, 2].flatMap((lon) => [49.85, 55.9].map((lat) => project(lon, lat)));
  const xs = corners.map(([x]) => x);
  const ys = corners.map(([, y]) => y);
  const [left, top] = [Math.min(...xs), Math.min(...ys)];
  return [left, top, Math.max(...xs) - left, Math.max(...ys) - top] as const;
})();

/** A triangle pointing up, centred on a point: the usual shape of a warning. */
const triangle = (x: number, y: number, r: number) =>
  `M${x},${y - r * 1.1}L${x + r},${y + r * 0.8}L${x - r},${y + r * 0.8}Z`;

/**
 * England's rivers and flood warnings. Every measured river is a small dot:
 * grey when within its usual range, coloured when outside it. Flood warnings
 * are triangles. Only the coloured marks can be pointed at.
 */
export function WaterMap({ water }: { water: WaterLatest }) {
  const [active, setActive] = useState<Mark | null>(null);
  const [frame, size] = useSize<HTMLDivElement>({ width: ENGLAND[2], height: ENGLAND[3] });
  const s = Math.max(ENGLAND[2] / size.width, ENGLAND[3] / size.height);

  const rivers: Mark[] = water.rivers.notable.map((river) => {
    const [x, y] = project(river.lon, river.lat);
    return {
      kind: "river",
      key: `river-${river.id}`,
      x,
      y,
      radius: river.state === "high" ? 3.5 : 2.5,
      title: riverName(river),
      detail: `${formatMetres(outsideBy(river))} m ${river.state === "high" ? "above" : "below"} its usual range`,
      color: RIVERS[river.state].color,
    };
  });
  const floods: Mark[] = water.floods.warnings.flatMap((warning) => {
    if (!warning.position) return [];
    const [x, y] = project(warning.position.lon, warning.position.lat);
    return [
      {
        kind: "flood",
        key: `flood-${warning.id}`,
        x,
        y,
        radius: FLOOD_SIZE,
        title: warning.area,
        detail: `${FLOODS[warning.severity].label}${warning.county ? ` · ${warning.county}` : ""}`,
        color: FLOODS[warning.severity].color,
      },
    ];
  });
  // Rivers above their range are drawn over those below, and warnings over everything.
  const marks = [...rivers.reverse(), ...floods.reverse()];
  const severities = new Set(water.floods.warnings.map((warning) => warning.severity));
  const drop = (mark: Mark) => setActive((current) => (current?.key === mark.key ? null : current));

  return (
    <figure className="map water-map">
      <div className="map-frame" ref={frame}>
        <svg
          viewBox={ENGLAND.join(" ")}
          role="group"
          aria-label="Map of England's flood warnings and river levels; the same warnings and rivers are in the lists beside it"
          style={{ "--s": s } as React.CSSProperties}
        >
          <path className="neighbours" d={map.neighbours} />
          <path className="britain" d={map.britain} />
          <NormalRivers positions={water.rivers.normal} />
          {marks.map((mark) =>
            mark.kind === "flood" ? (
              <path
                key={mark.key}
                className={`flood${mark.key === active?.key ? " active" : ""}`}
                d={triangle(mark.x, mark.y, FLOOD_SIZE * s)}
                style={{ "--color": mark.color } as React.CSSProperties}
              />
            ) : (
              <circle
                key={mark.key}
                className={`river${mark.key === active?.key ? " active" : ""}`}
                cx={mark.x}
                cy={mark.y}
                r={mark.radius * s}
                style={{ "--color": mark.color } as React.CSSProperties}
              />
            ),
          )}
          {marks.map((mark) => (
            <circle
              key={mark.key}
              className="map-target"
              cx={mark.x}
              cy={mark.y}
              r={HIT_RADIUS * s}
              tabIndex={mark.kind === "flood" ? 0 : -1}
              role="img"
              aria-label={`${mark.title}, ${mark.detail}`}
              onPointerEnter={() => setActive(mark)}
              onPointerLeave={() => drop(mark)}
              onFocus={() => setActive(mark)}
              onBlur={() => drop(mark)}
            />
          ))}
          {active && <MarkerLabel marker={active} s={s} viewBox={[...ENGLAND]} />}
        </svg>
      </div>
      <figcaption>
        {(["severe", "warning", "alert"] as const)
          .filter((severity) => severities.has(severity))
          .map((severity) => (
            <span key={severity} className="key-item">
              <span className="swatch triangle" style={{ "--color": FLOODS[severity].color } as React.CSSProperties} /> {FLOODS[severity].label}
            </span>
          ))}
        <span className="key-item">
          <span className="swatch round" style={{ background: RIVERS.high.color }} /> River above its usual range
        </span>
        <span className="key-item">
          <span className="swatch round" style={{ background: RIVERS.low.color }} /> Below
        </span>
        <span className="key-item">
          <span className="swatch round" style={{ background: RIVERS.normal.color }} /> Within
        </span>
      </figcaption>
    </figure>
  );
}

/** Well over a thousand dots that never respond to the pointer, so they are one path, drawn once. */
const NormalRivers = memo(function NormalRivers({ positions }: { positions: [number, number][] }) {
  const d = positions
    .map(([lon, lat]) => {
      const [x, y] = project(lon, lat);
      return `M${x.toFixed(1)},${y.toFixed(1)}h0`;
    })
    .join("");
  return <path className="rivers-normal" d={d} />;
});
