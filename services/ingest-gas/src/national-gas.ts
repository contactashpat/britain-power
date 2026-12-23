import type { DataOf, gasDailyUpdated, gasFlowsUpdated } from "@britain-power/events";
import type { GasEntryPoint } from "@britain-power/gas-network";
import { fromLondonTime } from "@britain-power/service-kit";

/**
 * National Gas Transmission's data portal. This file is the only place that
 * knows its addresses, file layouts and names for things.
 */
const PORTAL = process.env.NATIONAL_GAS_URL ?? "https://data.nationalgas.com";
/** The portal is slow, and now and then drops a connection part way. */
const REQUEST_TIMEOUT_MS = 60_000;

type Flows = DataOf<typeof gasFlowsUpdated>;
type Daily = DataOf<typeof gasDailyUpdated>;

async function fetchText(url: URL, signal?: AbortSignal): Promise<string> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.ok) throw new Error(`National Gas responded ${response.status} for ${url.pathname}`);
  return response.text();
}

/** Splits one CSV line, coping with commas inside quotes. */
function fields(line: string): string[] {
  const out: string[] = [];
  let field = "";
  let quoted = false;
  for (const char of line) {
    if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) {
      out.push(field);
      field = "";
    } else field += char;
  }
  return [...out, field];
}

/** "21/12/2026 22:10:00", as UK clocks showed it, as an instant. */
function instant(text: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}:\d{2}(?::\d{2})?)$/.exec(text.trim());
  if (!match) return null;
  const [, day, month, year, time] = match;
  return fromLondonTime(`${year}-${month}-${day}T${time!.length === 5 ? `${time}:00` : time}`);
}

/** "21/12/2026" as "2026-12-21". */
const isoDay = (text: string) => text.trim().replace(/^(\d{2})\/(\d{2})\/(\d{4})$/, "$3-$2-$1");

// ---- The live flows file ----

export const fetchLatestFlows = (signal?: AbortSignal) => fetchText(new URL("/api/latest-gas-flows-download", PORTAL), signal);

/** What the file calls each kind of demand. */
const DEMAND_NAMES = {
  local: "LDZ Offtake Flow",
  powerStations: "Power Station Demand Flow",
  industry: "Industrial Demand Flow",
  storage: "Storage Demand Flow",
  exports: "Interconnector Export Demand Flow",
} as const satisfies Record<keyof Flows["demand"], string>;
/** The pipelines gas leaves through: to Ireland from Moffat, and to Belgium and the Netherlands from Bacton. */
const EXPORT_NAMES = { ireland: "Moffat Export", belgium: "Bacton INT Export", netherlands: "Bacton BBL Export" } as const;
const TOTAL_SUPPLY = "TOTAL SUPPLY";
const TOTAL_DEMAND = "NTS Demand Flow";
const LINEPACK = "NTS Actual Linepack";

/**
 * The newest reading in the file that every series has, in our own terms.
 * The file is several tables one after another, each row a name, a value and
 * the time it was measured; the last few samples of each series are listed.
 * Null when the file holds no complete reading.
 */
export function toFlows(csv: string, entryPoints: GasEntryPoint[]): Flows | null {
  // name -> time -> value
  const series = new Map<string, Map<string, number>>();
  for (const line of csv.split(/\r?\n/)) {
    const [name, , value, timestamp] = fields(line);
    const at = timestamp && instant(timestamp);
    const number = Number(value);
    if (!name || !at || value === "" || !Number.isFinite(number)) continue;
    if (!series.has(name)) series.set(name, new Map());
    series.get(name)!.set(at, number);
  }

  const needed = [TOTAL_SUPPLY, TOTAL_DEMAND, LINEPACK, ...Object.values(DEMAND_NAMES)];
  const times = [...(series.get(TOTAL_SUPPLY)?.keys() ?? [])].sort().reverse();
  const measuredAt = times.find((time) => needed.every((name) => series.get(name)?.has(time)));
  if (!measuredAt) return null;

  // A meter can read a hair below zero when nothing is flowing.
  const at = (name: string) => Math.max(series.get(name)?.get(measuredAt) ?? 0, 0);
  const demand = Object.fromEntries(
    Object.entries(DEMAND_NAMES).map(([kind, name]) => [kind, at(name)]),
  ) as Flows["demand"];
  return {
    measuredAt,
    entries: entryPoints.map((point) => ({ id: point.id, mcmPerDay: at(point.feedName) })),
    demand,
    exportRoutes: { ireland: at(EXPORT_NAMES.ireland), belgium: at(EXPORT_NAMES.belgium), netherlands: at(EXPORT_NAMES.netherlands) },
    supplyMcmPerDay: at(TOTAL_SUPPLY),
    demandMcmPerDay: at(TOTAL_DEMAND),
    linepackMcm: at(LINEPACK),
  };
}

// ---- The once-a-day figures ----

/** The portal's own codes for the items we read. */
const ITEMS = {
  price: "PUBOB603",
  stock: "PUBOBJ330",
  space: "PUBOBJ333",
  openingLinepack: "PUBOB693",
  closingLinepack: "PUBOB30",
  notice: "PUBOBJ111154",
} as const;
const ITEM_NAMES = {
  price: "SAP, Actual Day",
  stock: "Storage, Daily Aggregated Stock level, D+1",
  space: "Storage, Daily Aggregated Available Capacity, D+1",
  openingLinepack: "Opening linepack, actual",
  closingLinepack: "Predicted Closing Linepack (PCLP1)",
  notice: "Gas Balancing Notification - Today",
} as const satisfies Record<keyof typeof ITEMS, string>;

/** The last few gas days of each item: enough to find the newest of each, whichever day that is. */
export function fetchDaily(now: Date, signal?: AbortSignal): Promise<string> {
  const day = (offset: number) => new Date(now.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
  const url = new URL("/api/find-gas-data-download", PORTAL);
  url.search = new URLSearchParams({
    applicableFor: "Y",
    dateFrom: day(-4),
    dateTo: day(0),
    dateType: "GASDAY",
    latestFlag: "Y",
    ids: Object.values(ITEMS).join(","),
    type: "CSV",
  }).toString();
  return fetchText(url, signal);
}

/** The newest value of each daily item. Rows are: published at, gas day, item name, value. */
export function toDaily(csv: string, observedAt: string): Daily {
  const newest = new Map<string, { gasDay: string; value: string }>();
  for (const line of csv.split(/\r?\n/).slice(1)) {
    const [, applicableFor, name, value] = fields(line);
    if (!applicableFor || !name || value === undefined) continue;
    const gasDay = isoDay(applicableFor);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(gasDay)) continue;
    const seen = newest.get(name);
    if (!seen || gasDay > seen.gasDay) newest.set(name, { gasDay, value: value.trim() });
  }
  const read = (item: keyof typeof ITEMS) => {
    const found = newest.get(ITEM_NAMES[item]);
    const number = Number(found?.value);
    return found && found.value !== "" && Number.isFinite(number) ? { gasDay: found.gasDay, value: number } : null;
  };

  const [price, stock, space, opening, closing] = [read("price"), read("stock"), read("space"), read("openingLinepack"), read("closingLinepack")];
  const notice = newest.get(ITEM_NAMES.notice);
  return {
    observedAt,
    price: price && { gasDay: price.gasDay, pencePerKwh: price.value },
    // Stock and room are only meaningful as a pair for the same day.
    storage: stock && space && stock.gasDay === space.gasDay ? { gasDay: stock.gasDay, stockKwh: stock.value, spaceKwh: space.value } : null,
    linepack: opening && {
      gasDay: opening.gasDay,
      openingMcm: opening.value,
      predictedClosingMcm: closing?.gasDay === opening.gasDay ? closing.value : null,
    },
    balancingNotice: notice ? !/^(none|no|n)?$/i.test(notice.value) : null,
  };
}
