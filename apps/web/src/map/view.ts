/** The part of the map on show: how far zoomed in, and the map point at its centre. */
export interface View {
  zoom: number;
  x: number;
  y: number;
}

export const MAX_ZOOM = 16;

/** Keep the zoom in range and the visible window inside the map. */
export function clampView(view: View, width: number, height: number): View {
  const zoom = Math.min(Math.max(view.zoom, 1), MAX_ZOOM);
  const halfW = width / zoom / 2;
  const halfH = height / zoom / 2;
  return {
    zoom,
    x: Math.min(Math.max(view.x, halfW), width - halfW),
    y: Math.min(Math.max(view.y, halfH), height - halfH),
  };
}

/** The view that just fits a set of points, with a margin, or null if there are none. */
export function viewAround(points: [number, number][], width: number, height: number): View | null {
  if (points.length === 0) return null;
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const MARGIN = 1.3;
  const zoom = Math.min(width / ((maxX - minX) * MARGIN || 1), height / ((maxY - minY) * MARGIN || 1));
  return clampView({ zoom, x: (minX + maxX) / 2, y: (minY + maxY) / 2 }, width, height);
}

/**
 * Zoom to `zoom` while keeping still the map point that sits at (fx, fy) of
 * the way across and down the visible window: the point under the pointer,
 * or between two fingers.
 */
export function zoomAbout(view: View, zoom: number, fx: number, fy: number, width: number, height: number): View {
  const next = Math.min(Math.max(zoom, 1), MAX_ZOOM);
  const anchorX = view.x + ((fx - 0.5) * width) / view.zoom;
  const anchorY = view.y + ((fy - 0.5) * height) / view.zoom;
  return clampView(
    { zoom: next, x: anchorX - ((fx - 0.5) * width) / next, y: anchorY - ((fy - 0.5) * height) / next },
    width,
    height,
  );
}
