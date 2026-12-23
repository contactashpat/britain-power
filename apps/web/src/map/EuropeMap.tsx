import { useState } from "react";
import { useSize } from "../charts/useWidth";
import { EUROPE_KINDS, flowDotPx, SHADES, shadeOf, type BorderFlow, type CountryMix } from "../europe";
import { formatGw, formatPercent } from "../format";
import map from "./europe-map.json";
import { MarkerLabel, type Marker } from "./MarkerLabel";

export const outlines = map.countries as Record<string, { d: string; x: number; y: number }>;

/** Screen pixels between one dot and the next, and how many a dot travels each second. */
const DOT_GAP_PX = 9;
const DOT_SPEED_PX = 14;

/**
 * Europe, with each country the site follows filled by how much of its
 * electricity is low-carbon. The share is also written on the country, so
 * the colour is never the only way to read it. Dots run along a line
 * between two countries when electricity is crossing their border, towards
 * the country receiving it; bigger dots mean more.
 */
export function EuropeMap({ mixes, borders, names }: { mixes: CountryMix[]; borders: BorderFlow[]; names: Record<string, string> }) {
  const [active, setActive] = useState<Marker | null>(null);
  const [frame, size] = useSize<HTMLDivElement>({ width: map.width, height: map.height });
  const s = Math.max(map.width / size.width, map.height / size.height);
  const mixOf = new Map(mixes.map((each) => [each.code, each]));
  const markerOf = (code: string): Marker | null => {
    const outline = outlines[code];
    const mix = mixOf.get(code);
    if (!outline || !mix) return null;
    return {
      key: code,
      x: outline.x,
      y: outline.y,
      radius: 10,
      title: `${mix.name} · ${formatPercent(mix.lowCarbon)}% low-carbon`,
      detail: `${formatGw(mix.totalMw)} GW, mostly ${EUROPE_KINDS[mix.biggest].label.toLowerCase()}`,
    };
  };

  return (
    <figure className="map europe-map">
      <div className="map-frame" ref={frame}>
        <svg
          viewBox={`0 0 ${map.width} ${map.height}`}
          role="group"
          aria-label="Map of Europe with each country shaded by the share of its electricity that is low-carbon; the same figures are in the table of countries"
          style={{ "--s": s } as React.CSSProperties}
        >
          <path className="neighbours" d={map.others} />
          {Object.entries(outlines).map(([code, outline]) => {
            const mix = mixOf.get(code);
            const marker = markerOf(code);
            return (
              <path
                key={code}
                className={`country${mix ? "" : " unknown"}${active?.key === code ? " active" : ""}`}
                d={outline.d}
                style={mix ? { fill: shadeOf(mix.lowCarbon).color } : undefined}
                tabIndex={marker ? 0 : undefined}
                role={marker ? "img" : undefined}
                aria-label={marker ? `${marker.title}, ${marker.detail}` : undefined}
                onPointerEnter={() => setActive(marker)}
                onPointerLeave={() => setActive((current) => (current?.key === code ? null : current))}
                onFocus={() => setActive(marker)}
                onBlur={() => setActive((current) => (current?.key === code ? null : current))}
              />
            );
          })}
          {Object.entries(outlines).map(([code, outline]) => {
            const mix = mixOf.get(code);
            return (
              mix && (
                <text key={code} className="country-share" x={outline.x} y={outline.y} textAnchor="middle" dominantBaseline="central">
                  {formatPercent(mix.lowCarbon)}%
                </text>
              )
            );
          })}
          {borders.map((border) => {
            const { x1, y1, x2, y2 } = border.line;
            const title = `${names[border.from] ?? border.from} to ${names[border.to] ?? border.to}: ${formatGw(border.mw)} GW`;
            return (
              <g key={border.key} className="border-flow">
                <line className="pipe" x1={x1} y1={y1} x2={x2} y2={y2} />
                <line
                  className="pipe-flow"
                  x1={x1}
                  y1={y1}
                  x2={x2}
                  y2={y2}
                  style={
                    {
                      "--dot": `${flowDotPx(border.mw) * s}px`,
                      "--gap": `${DOT_GAP_PX * s}px`,
                      "--time": `${DOT_GAP_PX / DOT_SPEED_PX}s`,
                    } as React.CSSProperties
                  }
                />
                <line className="border-hit" x1={x1} y1={y1} x2={x2} y2={y2}>
                  <title>{title}</title>
                </line>
              </g>
            );
          })}
          {active && <MarkerLabel marker={active} s={s} viewBox={[0, 0, map.width, map.height]} />}
        </svg>
      </div>
      <figcaption>
        {SHADES.map((shade) => (
          <span key={shade.label} className="key-item">
            <span className="swatch" style={{ background: shade.color }} /> {shade.label}
          </span>
        ))}
        <span className="key-item">
          <span className="swatch unknown" /> No recent figures
        </span>
        {borders.length > 0 && (
          <span className="key-note">Dots show electricity crossing a border, moving towards the country receiving it. Bigger dots, more power.</span>
        )}
      </figcaption>
    </figure>
  );
}
