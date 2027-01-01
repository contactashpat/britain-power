// Generates src/map/map-data.json: the map's outlines and link positions,
// already projected to SVG coordinates so the browser ships no map library.
// Run with `pnpm --filter @britain-power/web build:map` after changing anything here.
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { geoCentroid, geoConicConformal, geoGraticule, geoPath } from "d3-geo";
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { STATIONS, WIND_FARMS } from "@britain-power/stations";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";

const WIDTH = 720;
/** West, south, east, north: Ireland to Denmark, Normandy to southern Norway. */
const VIEW: [[number, number], [number, number]] = [[-11.5, 48.9], [10.2, 60.3]];

/**
 * Where each country's line is drawn, as [longitude, latitude]. These are
 * near the real landing points but placed for legibility, and all links to
 * one country share a line. `label` is where the country's name sits
 * relative to the far end.
 */
const LINKS: Record<string, { from: [number, number]; to: [number, number]; label: Label }> = {
  Norway: { from: [-1.5, 55.13], to: [5.4, 59.2], label: { dx: -8, dy: -22, anchor: "end" } },
  Denmark: { from: [0.3, 53.3], to: [8.1, 55.55], label: { dx: 4, dy: -26, anchor: "end" } },
  Netherlands: { from: [0.8, 51.5], to: [4.0, 52.0], label: { dx: 0, dy: -30, anchor: "end" } },
  Belgium: { from: [1.4, 51.3], to: [3.1, 51.3], label: { dx: 10, dy: 22, anchor: "start" } },
  France: { from: [-1.2, 50.8], to: [-0.4, 49.35], label: { dx: 12, dy: -14, anchor: "start" } },
  Ireland: { from: [-3.5, 53.3], to: [-6.1, 53.45], label: { dx: -10, dy: -4, anchor: "end" } },
  "Northern Ireland": { from: [-4.95, 55.0], to: [-5.9, 54.75], label: { dx: -10, dy: -22, anchor: "end" } },
};
interface Label {
  dx: number;
  dy: number;
  anchor: "start" | "end";
}

const UK_ID = "826";
const PARALLELS: [number, number] = [50, 58];

const require = createRequire(import.meta.url);
const world = JSON.parse(readFileSync(require.resolve("world-atlas/countries-50m.json"), "utf8")) as Topology;
const countries = feature(world, world.objects.countries as GeometryCollection) as FeatureCollection<
  Polygon | MultiPolygon
>;

// The UK arrives as one shape. Britain's grid does not include Northern
// Ireland, so its polygons are moved to the neighbours.
const isNorthernIreland = (polygon: Polygon) => {
  const [lon, lat] = geoCentroid(polygon);
  return lon < -5.4 && lat > 54 && lat < 55.4;
};
const polygonsOf = (f: Feature<Polygon | MultiPolygon>): Polygon[] =>
  f.geometry.type === "Polygon"
    ? [f.geometry]
    : f.geometry.coordinates.map((coordinates) => ({ type: "Polygon", coordinates }));
const multi = (polygons: Polygon[]): MultiPolygon => ({
  type: "MultiPolygon",
  coordinates: polygons.map((p) => p.coordinates),
});

const britain: Polygon[] = [];
const neighbours: Polygon[] = [];
for (const country of countries.features) {
  for (const polygon of polygonsOf(country)) {
    const target = country.id === UK_ID && !isNorthernIreland(polygon) ? britain : neighbours;
    target.push(polygon);
  }
}

const view = geoGraticule().extent(VIEW).outline();
const projection = geoConicConformal().parallels(PARALLELS).rotate([1, 0]).fitWidth(WIDTH, view);
const height = Math.ceil(geoPath(projection).bounds(view)[1][1]);
projection.clipExtent([[0, 0], [WIDTH, height]]);
const path = geoPath(projection).digits(1);

const round = (point: [number, number] | null): [number, number] => {
  if (!point) throw new Error("A point is outside the map");
  return [Math.round(point[0] * 10) / 10, Math.round(point[1] * 10) / 10];
};

const data = {
  width: WIDTH,
  height,
  // Enough for the browser to place live points itself; see src/map/project.ts.
  projection: {
    scale: projection.scale(),
    translate: projection.translate(),
    rotate: projection.rotate()[0],
    parallels: PARALLELS,
  },
  britain: path(multi(britain)) ?? "",
  neighbours: path(multi(neighbours)) ?? "",
  links: Object.fromEntries(
    Object.entries(LINKS).map(([country, link]) => [
      country,
      { from: round(projection(link.from)), to: round(projection(link.to)), label: link.label },
    ]),
  ),
  // Largest first, so smaller dots are drawn on top of the ones they overlap.
  stations: [...STATIONS]
    .sort((a, b) => b.capacityMw - a.capacityMw)
    .map(({ id, name, fuel, capacityMw, lon, lat }) => {
      const [x, y] = round(projection([lon, lat]));
      if (x < 0 || x > WIDTH || y < 0 || y > height) throw new Error(`${name} is outside the map`);
      return { id, name, fuel, capacityMw, x, y };
    }),
  // Smallest last, as for stations. One or two may fall off the edge of the map; those are left out.
  // A farm with an id reports to the grid, so the page can look up what it is making.
  windFarms: WIND_FARMS.map(({ id, name, capacityMw, lon, lat }) => {
    const [x, y] = round(projection([lon, lat]));
    return { ...(id && { id }), name, capacityMw, x, y };
  }).filter(({ x, y }) => x >= 0 && x <= WIDTH && y >= 0 && y <= height),
};

const out = new URL("../src/map/map-data.json", import.meta.url);
writeFileSync(out, `${JSON.stringify(data)}\n`);
console.log(
  `map ${WIDTH}x${height}, ${data.windFarms.length} of ${WIND_FARMS.length} smaller wind farms, ${Math.round(JSON.stringify(data).length / 1024)} KB`,
);
