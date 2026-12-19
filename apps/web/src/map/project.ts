import map from "./map-data.json";

/**
 * Where a longitude and latitude fall on the map, in the map's own
 * coordinates. The outlines are projected ahead of time by the build script;
 * this repeats the same projection (Lambert conformal conic) for points that
 * only arrive with live data, without shipping a map library to the browser.
 * The parameters come from the build, so the two cannot drift apart.
 */
const { scale, translate, rotate, parallels } = map.projection;
const RADIANS = Math.PI / 180;
const tanHalf = (phi: number) => Math.tan(Math.PI / 4 + phi / 2);

const phi0 = parallels[0]! * RADIANS;
const phi1 = parallels[1]! * RADIANS;
const n = Math.log(Math.cos(phi0) / Math.cos(phi1)) / Math.log(tanHalf(phi1) / tanHalf(phi0));
const f = (Math.cos(phi0) * tanHalf(phi0) ** n) / n;

export function project(lon: number, lat: number): [number, number] {
  const lambda = (lon + rotate) * RADIANS;
  const r = f / tanHalf(lat * RADIANS) ** n;
  return [translate[0]! + scale * r * Math.sin(n * lambda), translate[1]! - scale * (f - r * Math.cos(n * lambda))];
}
