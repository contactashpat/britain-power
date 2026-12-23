import type { GasLatest } from "@britain-power/api-contract";
import { GAS_SOURCES } from "../gas";

type Flows = NonNullable<GasLatest["flows"]>;
type Point = [lon: number, lat: number];

/**
 * A picture of the pipelines, not a survey of them. The sea lines and the
 * terminals are where they really are; the lines across the country are a
 * handful of straightened trunk routes standing in for a dense network.
 *
 * What moves along a sea line is measured. What moves along a land line is
 * worked out: everything that came in upstream of it, as if all of it flowed
 * on towards the middle of the country.
 */
export interface GasRoute {
  id: string;
  /** In the direction the gas is travelling. */
  points: Point[];
  color: string;
  /** Million cubic metres a day. Nothing is moving when this is zero. */
  flow: number;
  /** Tankers rather than a pipe. */
  shipping?: boolean;
}

export interface GasLabel {
  id: string;
  at: Point;
  /** Which side of the point the text sits on. */
  side: "left" | "right";
  name: string;
  /** Million cubic metres a day, and whether it is leaving. Null when not known. */
  flow: number | null;
  out?: boolean;
  color: string;
}

/** Pipes that only carry gas onward wear a neutral colour: by then it is all just gas. */
export const TRUNK_COLOR = "#cfcfcf";

// Terminals and the junctions between trunk routes.
const ST_FERGUS: Point = [-1.84, 57.57];
const MOFFAT: Point = [-3.45, 55.33];
const BARROW: Point = [-3.2, 54.1];
const LANCASHIRE: Point = [-2.7, 53.95];
const CHESHIRE: Point = [-2.45, 53.22];
const TEESSIDE: Point = [-1.18, 54.61];
const YORKSHIRE: Point = [-1.0, 53.65];
const EASINGTON: Point = [0.12, 53.65];
const MIDLANDS: Point = [-1.5, 52.6];
const BACTON: Point = [1.46, 52.86];
const FENS: Point = [-0.2, 52.55];
const LONDON: Point = [-0.25, 51.75];
const GRAIN: Point = [0.71, 51.44];
const MILFORD: Point = [-5.04, 51.71];
const SEVERN: Point = [-2.3, 51.95];

export function gasRoutes(flows: Flows): { routes: GasRoute[]; labels: GasLabel[] } {
  const byId = new Map(flows.entries.map((entry) => [entry.id, entry.mcmPerDay]));
  const sum = (...ids: string[]) => ids.reduce((total, id) => total + (byId.get(id) ?? 0), 0);
  const out = flows.exportRoutes;

  const stFergus = sum("st-fergus-mobil", "st-fergus-nsmp", "st-fergus-shell");
  const teesside = sum("teesside-cats", "teesside-nsmp");
  const norway = sum("easington-langeled");
  const easingtonSea = sum("easington-dimlington", "easington-rough");
  const humber = norway + easingtonSea + sum("aldbrough", "hornsea", "theddlethorpe");
  const barrow = sum("barrow");
  const cheshire = sum("hilltop", "hole-house-farm", "holford", "stublach");
  const bactonSea = sum("bacton-perenco", "bacton-seal", "bacton-shell");
  const milford = sum("milford-dragon", "milford-south-hook");
  const grain = sum("grain");
  // Each interconnector runs one way at a time; the larger figure says which.
  const netherlands = sum("bacton-bbl") - (out?.netherlands ?? 0);
  const belgium = sum("bacton-ic") - (out?.belgium ?? 0);
  const ireland = out?.ireland ?? 0;

  const south = Math.max(stFergus - ireland, 0);
  const west = south + barrow;
  const bactonNet = bactonSea + netherlands + belgium;
  const bacton = Math.max(bactonNet, 0);
  const { northSea, norway: norwayColor, lng, continent } = {
    northSea: GAS_SOURCES.northSea.color,
    norway: GAS_SOURCES.norway.color,
    lng: GAS_SOURCES.lng.color,
    continent: GAS_SOURCES.continent.color,
  };
  /** A line that can run either way: positive is towards Britain. */
  const eitherWay = (id: string, towardsBritain: Point[], net: number): GasRoute => ({
    id,
    points: net >= 0 ? towardsBritain : [...towardsBritain].reverse(),
    color: net >= 0 ? continent : TRUNK_COLOR,
    flow: Math.abs(net),
  });

  const routes: GasRoute[] = [
    // The sea: measured.
    { id: "sea-st-fergus", points: [[0.9, 59.0], [-0.5, 58.2], ST_FERGUS], color: northSea, flow: stFergus },
    { id: "sea-teesside", points: [[1.9, 56.5], [0.3, 55.4], TEESSIDE], color: northSea, flow: teesside },
    { id: "sea-norway", points: [[3.7, 59.0], [2.4, 57.2], [1.1, 55.2], EASINGTON], color: norwayColor, flow: norway },
    { id: "sea-easington", points: [[1.5, 54.0], EASINGTON], color: northSea, flow: easingtonSea },
    { id: "sea-bacton", points: [[2.5, 53.6], BACTON], color: northSea, flow: bactonSea },
    { id: "sea-barrow", points: [[-3.95, 53.85], BARROW], color: northSea, flow: barrow },
    eitherWay("sea-netherlands", [[4.7, 52.95], BACTON], netherlands),
    eitherWay("sea-belgium", [[3.2, 51.35], [2.5, 52.2], BACTON], belgium),
    { id: "sea-ireland", points: [MOFFAT, [-4.6, 55.0], [-5.4, 54.5], [-6.1, 53.6]], color: TRUNK_COLOR, flow: ireland },
    { id: "ships-milford", points: [[-8.4, 50.5], [-6.4, 51.3], MILFORD], color: lng, flow: milford, shipping: true },
    { id: "ships-grain", points: [[2.3, 50.95], [1.7, 51.45], GRAIN], color: lng, flow: grain, shipping: true },
    // The land: worked out from what came in upstream.
    { id: "land-scotland", points: [ST_FERGUS, [-2.4, 56.95], [-3.2, 56.3], MOFFAT], color: TRUNK_COLOR, flow: stFergus },
    { id: "land-borders", points: [MOFFAT, [-2.95, 54.85], LANCASHIRE], color: TRUNK_COLOR, flow: south },
    { id: "land-barrow", points: [BARROW, LANCASHIRE], color: TRUNK_COLOR, flow: barrow },
    { id: "land-north-west", points: [LANCASHIRE, CHESHIRE], color: TRUNK_COLOR, flow: west },
    { id: "land-cheshire", points: [CHESHIRE, MIDLANDS], color: TRUNK_COLOR, flow: west + cheshire },
    { id: "land-teesside", points: [TEESSIDE, [-1.35, 54.1], YORKSHIRE], color: TRUNK_COLOR, flow: teesside },
    { id: "land-humber", points: [EASINGTON, YORKSHIRE], color: TRUNK_COLOR, flow: humber },
    { id: "land-yorkshire", points: [YORKSHIRE, MIDLANDS], color: TRUNK_COLOR, flow: teesside + humber },
    // When more leaves through Bacton than lands there, gas crosses Norfolk the other way to reach it.
    {
      id: "land-norfolk",
      points: bactonNet >= 0 ? [BACTON, FENS] : [FENS, BACTON],
      color: TRUNK_COLOR,
      flow: Math.abs(bactonNet),
    },
    { id: "land-fens", points: [FENS, MIDLANDS], color: TRUNK_COLOR, flow: bacton / 2 },
    { id: "land-east", points: [FENS, LONDON], color: TRUNK_COLOR, flow: bacton / 2 },
    { id: "land-grain", points: [GRAIN, LONDON], color: TRUNK_COLOR, flow: grain },
    { id: "land-wales", points: [MILFORD, [-3.6, 51.85], SEVERN], color: TRUNK_COLOR, flow: milford },
    { id: "land-severn", points: [SEVERN, MIDLANDS], color: TRUNK_COLOR, flow: milford },
  ];

  const labels: GasLabel[] = [
    { id: "st-fergus", at: ST_FERGUS, side: "left", name: "St Fergus", flow: stFergus, color: northSea },
    { id: "teesside", at: TEESSIDE, side: "left", name: "Teesside", flow: teesside, color: northSea },
    { id: "easington", at: EASINGTON, side: "right", name: "Easington", flow: norway + easingtonSea, color: norwayColor },
    { id: "bacton", at: [1.46, 52.62], side: "left", name: "Bacton", flow: bactonSea + sum("bacton-bbl", "bacton-ic"), color: northSea },
    { id: "grain", at: [0.71, 51.2], side: "right", name: "Isle of Grain", flow: grain, color: lng },
    { id: "milford", at: MILFORD, side: "left", name: "Milford Haven", flow: milford, color: lng },
    { id: "norway", at: [2.9, 57.9], side: "right", name: "From Norway", flow: norway, color: norwayColor },
    { id: "ireland", at: [-5.6, 54.3], side: "left", name: "To Ireland", flow: out ? ireland : null, out: true, color: TRUNK_COLOR },
    {
      id: "netherlands",
      at: [3.9, 52.93],
      side: "right",
      name: "Netherlands",
      flow: out ? Math.abs(netherlands) : null,
      out: netherlands < 0,
      color: continent,
    },
    { id: "belgium", at: [3.0, 51.75], side: "right", name: "Belgium", flow: out ? Math.abs(belgium) : null, out: belgium < 0, color: continent },
    { id: "tankers", at: [-7.6, 50.75], side: "right", name: "LNG tankers", flow: null, color: lng },
  ];
  return { routes, labels };
}

/** Below this nothing is moving worth drawing. */
export const MOVING_FROM = 0.05;

/** How fast the dots travel, in screen pixels a second, and how big they are: both grow with the flow, gently. */
export const dotSpeed = (flow: number) => 7 + Math.sqrt(flow) * 3.2;
export const dotSize = (flow: number) => Math.min(1.5 + Math.sqrt(flow) * 0.17, 3.2);
