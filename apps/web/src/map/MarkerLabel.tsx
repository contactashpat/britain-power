/** A mark on a map that can be pointed at. */
export interface Marker {
  key: string;
  x: number;
  y: number;
  radius: number;
  title: string;
  detail: string;
}

/** Roughly how wide one character of the 13px label is; SVG cannot size a box to its text. */
const LABEL_CHAR_WIDTH = 7.2;

/** The name and detail of the mark being pointed at, kept inside the visible map. */
export function MarkerLabel({ marker, s, viewBox }: { marker: Marker; s: number; viewBox: number[] }) {
  const [left, top, viewWidth, viewHeight] = viewBox as [number, number, number, number];
  const width = (Math.max(marker.title.length, marker.detail.length) * LABEL_CHAR_WIDTH + 16) * s;
  const gap = (marker.radius + 6) * s;
  const onLeft = marker.x + gap + width > left + viewWidth;
  const x = onLeft ? marker.x - gap - width : marker.x + gap;
  const y = Math.min(Math.max(marker.y - 20 * s, top + 2 * s), top + viewHeight - 42 * s);
  return (
    <g className="map-label">
      <rect x={x} y={y} width={width} height={40 * s} rx={4 * s} />
      <text x={x + 8 * s} y={y + 16 * s}>
        <tspan className="place">{marker.title}</tspan>
        <tspan className="amount" x={x + 8 * s} dy="1.25em">
          {marker.detail}
        </tspan>
      </text>
    </g>
  );
}
