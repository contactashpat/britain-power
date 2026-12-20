/**
 * Builds src/wind-farms.json from the government's Renewable Energy Planning
 * Database: every working wind farm in Great Britain that is not already in
 * stations.json as a large station.
 *
 *   node scripts/build-wind-farms.ts path/to/REPD_Publication.csv
 *
 * The database is published quarterly at
 * https://www.gov.uk/government/publications/renewable-energy-planning-database-quarterly-extract
 * under the Open Government Licence v3.0.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { STATIONS } from "../src/index.ts";
import { osgbToLonLat } from "../src/osgb.ts";

/** Splits CSV text into rows of fields, coping with quoted commas and line breaks. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!;
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      row.push(field);
      field = "";
    } else if (char === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (char !== "\r") field += char;
  }
  if (field || row.length) rows.push([...row, field]);
  return rows;
}

const kmBetween = (a: { lon: number; lat: number }, b: { lon: number; lat: number }) => {
  const dy = (a.lat - b.lat) * 111.2;
  const dx = (a.lon - b.lon) * 111.2 * Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot(dx, dy);
};

/** Words that say nothing about which farm it is. */
const FILLER = /\b(wind|farm|windfarm|offshore|onshore|extension|ext|phase|project|the|and|of|one|two|three|a|b|c|[0-9]+|i+)\b/g;
const words = (name: string) =>
  new Set(
    name
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9 ]/g, " ")
      .replace(FILLER, " ")
      .split(/\s+/)
      .filter(Boolean),
  );

const path = process.argv[2];
if (!path) throw new Error("Give the path to the REPD CSV file");
// The file is published in the Windows character set, not UTF-8.
const [header, ...rows] = parseCsv(new TextDecoder("windows-1252").decode(readFileSync(path)));
const column = (name: string) => {
  const index = header!.findIndex((heading) => heading.trim() === name);
  if (index < 0) throw new Error(`The file has no "${name}" column`);
  return (row: string[]) => (row[index] ?? "").trim();
};
const [site, technology, capacity, status, country, x, y] = [
  "Site Name",
  "Technology Type",
  "Installed Capacity (MWelec)",
  "Development Status (short)",
  "Country",
  "X-coordinate",
  "Y-coordinate",
].map(column) as [(row: string[]) => string, ...((row: string[]) => string)[]];

const large = STATIONS.filter((station) => station.fuel === "wind").map((station) => ({ ...station, words: words(station.name) }));

const farms = rows
  .filter((row) => technology!(row).startsWith("Wind") && status!(row) === "Operational")
  // Northern Ireland is on a separate grid, and its positions use a different national grid.
  .filter((row) => country!(row) !== "Northern Ireland")
  .map((row) => ({
    name: site(row).replace(/\s+/g, " "),
    capacityMw: Number(capacity!(row).replace(/,/g, "")),
    offshore: technology!(row) === "Wind Offshore",
    ...osgbToLonLat(Number(x!(row)), Number(y!(row))),
  }))
  .filter((farm) => Number.isFinite(farm.capacityMw) && Number.isFinite(farm.lon) && Number.isFinite(farm.lat));

// A farm that shares a distinctive word with a large station nearby is that station, or a phase of it.
const matched = new Map<string, string[]>();
const rest = farms.filter((farm) => {
  const own = words(farm.name);
  const station = large.find(
    (candidate) => kmBetween(farm, candidate) < (farm.offshore ? 60 : 30) && [...candidate.words].some((word) => own.has(word)),
  );
  if (!station) return true;
  matched.set(station.name, [...(matched.get(station.name) ?? []), `${farm.name} (${farm.capacityMw} MW)`]);
  return false;
});

for (const station of large) {
  console.log(`${station.name}: ${matched.get(station.name)?.join("; ") ?? "— nothing matched"}`);
}
const stillLarge = rest.filter((farm) => farm.capacityMw >= 300);
if (stillLarge.length) console.log("\n300 MW or more and not matched:", stillLarge.map((farm) => `${farm.name} (${farm.capacityMw})`).join("; "));

const output = rest
  .sort((a, b) => b.capacityMw - a.capacityMw || a.name.localeCompare(b.name))
  .map((farm) => ({
    name: farm.name,
    capacityMw: Math.round(farm.capacityMw * 10) / 10,
    lon: Math.round(farm.lon * 1000) / 1000,
    lat: Math.round(farm.lat * 1000) / 1000,
    ...(farm.offshore && { offshore: true }),
  }));
writeFileSync(new URL("../src/wind-farms.json", import.meta.url), `[\n${output.map((farm) => `  ${JSON.stringify(farm)}`).join(",\n")}\n]\n`);
console.log(`\n${farms.length} working wind farms in Great Britain; ${farms.length - rest.length} are large stations already listed; wrote ${output.length}`);
