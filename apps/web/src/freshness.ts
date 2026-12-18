import type { Dashboard } from "./server/api";
import { formatTime } from "./format";

const MINUTE_MS = 60_000;

/**
 * How old each kind of figure may be before the page says so. Each allows
 * for the feed's normal delay: fuel mix arrives every 5 minutes, price and
 * carbon every 30, and carbon is measured about an hour behind.
 */
export const STALE_AFTER_MS = {
  generation: 20 * MINUTE_MS,
  price: 120 * MINUTE_MS,
  carbon: 180 * MINUTE_MS,
};

export function isStale(kind: keyof typeof STALE_AFTER_MS, at: string, asOf: string): boolean {
  return Date.parse(asOf) - Date.parse(at) > STALE_AFTER_MS[kind];
}

export function formatAge(at: string, asOf: string): string {
  const minutes = Math.max(0, Math.round((Date.parse(asOf) - Date.parse(at)) / MINUTE_MS));
  if (minutes < 1) return "less than a minute";
  if (minutes < 90) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} hours` : `${Math.round(hours / 24)} days`;
}

/** Plain-language warnings to show above the figures. Empty when all is well. */
export function warnings(dashboard: Dashboard): string[] {
  const { asOf, live, fetchedAt, latest, market } = dashboard;
  const found: string[] = [];
  if (!live) {
    found.push(
      `The data service can't be reached. These are the figures it gave us at ${formatTime(fetchedAt)}, ${formatAge(fetchedAt, asOf)} ago.`,
    );
  }
  if (latest && isStale("generation", latest.measuredAt, asOf)) {
    found.push(
      `New readings have stopped arriving. The power figures are from ${formatTime(latest.measuredAt)}, ${formatAge(latest.measuredAt, asOf)} ago.`,
    );
  }
  return found;
}
