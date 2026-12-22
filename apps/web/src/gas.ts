import type { GasHistory, GasLatest } from "@britain-power/api-contract";
import { GAS_GROUPS, type GasGroup } from "@britain-power/gas-network";
import type { FlowNode } from "./charts/flow";
import type { Series } from "./charts/TimeChart";

type Flows = NonNullable<GasLatest["flows"]>;

/**
 * Where gas comes from, each with its own colour wherever it appears. The
 * order is the order of the stack in the history chart, chosen (and checked)
 * so that neighbours stay distinct for colour-blind readers.
 */
export const GAS_SOURCES: Record<GasGroup, { label: string; short: string; color: string }> = {
  northSea: { label: GAS_GROUPS.northSea, short: "UK North Sea", color: "#e76624" },
  norway: { label: GAS_GROUPS.norway, short: "Norway", color: "#9887ef" },
  lng: { label: GAS_GROUPS.lng, short: "Tankers (LNG)", color: "#00a888" },
  continent: { label: GAS_GROUPS.continent, short: "The continent", color: "#d28e05" },
  storage: { label: GAS_GROUPS.storage, short: "From storage", color: "#338ced" },
};
export const GAS_GROUP_ORDER = Object.keys(GAS_SOURCES) as GasGroup[];
export const OTHER_GAS = { key: "other", label: "Other", color: "#8a8a8a" };
/** Each source as it reads in the middle of a sentence. */
export const GAS_SOURCE_PHRASES: Record<GasGroup, string> = {
  northSea: "the UK North Sea",
  norway: "Norway",
  lng: "tankers (LNG)",
  continent: "Belgium and the Netherlands",
  storage: "storage",
};
const USE_COLOR = "#9c9c9c";
const PIPES_COLOR = "#cfcfcf";

export const isGasGroup = (group: string): group is GasGroup => group in GAS_SOURCES;

/** Supply added up by where the gas is from, largest first. */
export function gasByGroup(flows: Flows): { key: GasGroup; label: string; short: string; color: string; mcmPerDay: number }[] {
  const totals = new Map<GasGroup, number>();
  for (const entry of flows.entries) {
    if (isGasGroup(entry.group)) totals.set(entry.group, (totals.get(entry.group) ?? 0) + entry.mcmPerDay);
  }
  return GAS_GROUP_ORDER.map((key) => ({ key, ...GAS_SOURCES[key], mcmPerDay: totals.get(key) ?? 0 })).sort(
    (a, b) => b.mcmPerDay - a.mcmPerDay,
  );
}

/**
 * Both sides of the flow diagram. What comes in and what is used are never
 * quite equal: the difference is gas being packed into the pipes, or drawn
 * out of them, and it is shown as such so the two sides add up.
 */
export function gasFlow(flows: Flows): { sources: FlowNode[]; uses: FlowNode[] } {
  const node = (key: string, label: string, color: string, amount: number): FlowNode => ({ key, label, color, mw: amount });
  const groups = gasByGroup(flows);
  const listed = groups.reduce((sum, group) => sum + group.mcmPerDay, 0);
  const unlisted = flows.supplyMcmPerDay - listed;

  const sources = [
    // Short names: the diagram has a narrow column for labels.
    ...groups.map((group) => node(group.key, group.short, group.color, group.mcmPerDay)),
    // The feed's total includes a little that it does not itemise.
    ...(unlisted > 1 ? [node(OTHER_GAS.key, OTHER_GAS.label, OTHER_GAS.color, unlisted)] : []),
  ].filter((source) => source.mw > 0.05);
  const uses = [
    node("local", "Homes, shops", USE_COLOR, flows.demand.local),
    node("powerStations", "Power stations", USE_COLOR, flows.demand.powerStations),
    node("exports", "Exported", USE_COLOR, flows.demand.exports),
    node("industry", "Big industry", USE_COLOR, flows.demand.industry),
    node("storage", "Into storage", USE_COLOR, flows.demand.storage),
  ]
    .filter((use) => use.mw > 0.05)
    .sort((a, b) => b.mw - a.mw);

  const sum = (nodes: FlowNode[]) => nodes.reduce((total, each) => total + each.mw, 0);
  const spare = sum(sources) - sum(uses);
  if (spare > 0.05) uses.push(node("pipes", "Into the pipes", PIPES_COLOR, spare));
  if (spare < -0.05) sources.push(node("pipes", "From the pipes", PIPES_COLOR, -spare));
  return { sources, uses };
}

/** How full the storage sites are, 0 to 1. Null when it is not known. */
export function storageFill(storage: GasLatest["storage"]): number | null {
  if (!storage) return null;
  const capacity = storage.stockKwh + storage.spaceKwh;
  return capacity > 0 ? storage.stockKwh / capacity : null;
}

/** Supply over time, one series per source, for the stacked chart. */
export function gasSupplyHistory(history: GasHistory): { times: number[]; series: Series[] } {
  return {
    times: history.points.map((point) => Date.parse(point.measuredAt)),
    series: GAS_GROUP_ORDER.map((key) => ({
      key,
      ...GAS_SOURCES[key],
      values: history.points.map((point) => point.groups[key] ?? 0),
    })).filter((series) => series.values.some((value) => value > 0)),
  };
}

const whole = new Intl.NumberFormat("en-GB", { maximumFractionDigits: 0 });
const oneDecimal = new Intl.NumberFormat("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
/** Millions of cubic metres: whole numbers, with a decimal for small ones. */
export const formatMcm = (mcm: number) => (Math.abs(mcm) >= 10 ? whole.format(mcm) : oneDecimal.format(mcm));
/** A stock of gas as energy, in terawatt hours. */
export const formatTwh = (kwh: number) => oneDecimal.format(kwh / 1e9);
