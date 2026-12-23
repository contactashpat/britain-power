import { BRITAIN, EUROPE_COUNTRIES } from "@britain-power/europe-grid";
import { geoArea, geoConicConformal, geoGraticule, geoPath } from "d3-geo";
import type { Feature, FeatureCollection, MultiPolygon, Polygon } from "geojson";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";

/**
 * Draws the map of Europe the site uses: one outline per country it follows,
 * and one for everywhere else. Run with `pnpm build:europe-map` after
 * changing the list of countries; the result is committed.
 */
const WIDTH = 720;
/** West, south, east, north: Portugal to eastern Poland, Gibraltar to the top of Norway. */
const VIEW: [[number, number], [number, number]] = [[-11, 35.6], [26, 71.4]];
const PARALLELS: [number, number] = [43, 62];

const require = createRequire(import.meta.url);
const world = JSON.parse(readFileSync(require.resolve("world-atlas/countries-50m.json"), "utf8")) as Topology;
const all = feature(world, world.objects.countries as GeometryCollection) as FeatureCollection<Polygon | MultiPolygon>;

const view = geoGraticule().extent(VIEW).outline();
const projection = geoConicConformal().parallels(PARALLELS).rotate([-8, 0]).fitWidth(WIDTH, view);
const height = Math.ceil(geoPath(projection).bounds(view)[1][1]);
projection.clipExtent([[0, 0], [WIDTH, height]]);
const path = geoPath(projection).digits(1);

const polygonsOf = (f: Feature<Polygon | MultiPolygon>): Polygon[] =>
  f.geometry.type === "Polygon" ? [f.geometry] : f.geometry.coordinates.map((coordinates) => ({ type: "Polygon", coordinates }));

const followed = new Map([...EUROPE_COUNTRIES, BRITAIN].map((country) => [country.mapId, country.code]));
const countries: Record<string, { d: string; x: number; y: number }> = {};
const others: Polygon[] = [];
for (const country of all.features) {
  const code = followed.get(String(country.id));
  if (!code) {
    others.push(...polygonsOf(country));
    continue;
  }
  // Labels sit in the middle of the mainland, not somewhere between it and its islands.
  const mainland = polygonsOf(country).reduce((largest, polygon) => (geoArea(polygon) > geoArea(largest) ? polygon : largest));
  const [x, y] = path.centroid(mainland);
  countries[code] = { d: path(country) ?? "", x: Math.round(x), y: Math.round(y) };
}
for (const code of followed.values()) if (!countries[code]?.d) throw new Error(`${code} is not on the map`);

const data = {
  width: WIDTH,
  height,
  countries,
  others: path({ type: "MultiPolygon", coordinates: others.map((polygon) => polygon.coordinates) }) ?? "",
};
writeFileSync(new URL("../src/map/europe-map.json", import.meta.url), `${JSON.stringify(data)}\n`);
console.log(`europe map ${WIDTH}x${height}, ${Object.keys(countries).length} countries, ${Math.round(JSON.stringify(data).length / 1024)} KB`);
