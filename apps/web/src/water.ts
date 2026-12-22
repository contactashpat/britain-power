import type { RainHistory, WaterLatest } from "@britain-power/api-contract";
import type { FloodSeverity } from "@britain-power/events";

/**
 * How the water page words and colours things. Flood severities are states,
 * so they wear warning colours; river levels are a scale with a middle, so
 * they wear two opposed colours either side of grey.
 */
export const FLOODS: Record<FloodSeverity, { label: string; plural: string; meaning: string; color: string }> = {
  severe: { label: "Severe flood warning", plural: "severe flood warnings", meaning: "Danger to life", color: "#d6336c" },
  warning: { label: "Flood warning", plural: "flood warnings", meaning: "Flooding is expected; act now", color: "#e8742a" },
  alert: { label: "Flood alert", plural: "flood alerts", meaning: "Flooding is possible; be prepared", color: "#f0d000" },
};

export const RIVERS = {
  high: { label: "Above its usual range", color: "#338ced" },
  normal: { label: "Within its usual range", color: "#858585" },
  low: { label: "Below its usual range", color: "#c9783a" },
} as const;

export type River = WaterLatest["rivers"]["notable"][number];

const whole = new Intl.NumberFormat("en-GB");
const metres = new Intl.NumberFormat("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const millimetres = new Intl.NumberFormat("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const formatCount = (count: number) => whole.format(count);
export const formatMetres = (level: number) => metres.format(level);
export const formatMm = (mm: number) => millimetres.format(mm);

/** "1 flood alert", "3 flood warnings", "no severe flood warnings". */
export const countOf = (count: number, severity: FloodSeverity) =>
  `${count === 0 ? "no" : formatCount(count)} ${count === 1 ? FLOODS[severity].label.toLowerCase() : FLOODS[severity].plural}`;

export function floodCounts(warnings: WaterLatest["floods"]["warnings"]): Record<FloodSeverity, number> {
  const counts = { severe: 0, warning: 0, alert: 0 };
  for (const warning of warnings) counts[warning.severity]++;
  return counts;
}

export const riversMeasured = (rivers: WaterLatest["rivers"]) => rivers.counts.low + rivers.counts.normal + rivers.counts.high;

/** How far outside its usual range a river is, in metres: above the top, or below the bottom. */
export const outsideBy = (river: River) =>
  river.state === "high" ? river.level - river.typicalHigh : river.typicalLow - river.level;

/** A river's name for a list: "River Sow at Great Bridgford". */
export const riverName = (river: Pick<River, "name" | "river">) => (river.river ? `${river.river} at ${river.name}` : river.name);

/** The share of rain gauges catching rain in each 15 minutes, as a chart series. */
export function rainSeries(history: RainHistory): { times: number[]; values: number[] } {
  const points = history.points.filter((point) => point.gauges > 0);
  return {
    times: points.map((point) => Date.parse(point.measuredAt)),
    values: points.map((point) => (point.raining / point.gauges) * 100),
  };
}
