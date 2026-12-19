import type { Outage } from "@britain-power/events";
import { z } from "zod";

/**
 * UK Power Networks' live faults, from its open data portal (CC BY 4.0).
 * This file is the only place that knows the portal's field names.
 */
const UKPN_URL =
  process.env.UKPN_FAULTS_URL ??
  "https://ukpowernetworks.opendatasoft.com/api/explore/v2.1/catalog/datasets/ukpn-live-faults/records";
const REQUEST_TIMEOUT_MS = 20_000;
/** The portal's largest page. */
const PAGE_SIZE = 100;
/** A storm could open thousands of faults; beyond this something is wrong with the paging. */
const MAX_PAGES = 50;

const recordSchema = z.object({
  incidentreference: z.string(),
  /** Unplanned, Planned, Multiple (several faults reported as one) or Restored. */
  powercuttype: z.string(),
  // Clock times in UK local time, with no zone given.
  receiveddate: z.string().nullable(),
  planneddate: z.string().nullable(),
  estimatedrestorationdate: z.string().nullable(),
  nocustomeraffected: z.number().nullable(),
  noplannedcustomers: z.number().nullable(),
  postcodesaffected: z.string().nullable(),
  geopoint: z.object({ lon: z.number(), lat: z.number() }).nullable(),
});
export type UkpnRecord = z.infer<typeof recordSchema>;
const pageSchema = z.object({ total_count: z.number(), results: z.array(recordSchema) });

export async function fetchUkpnFaults(signal?: AbortSignal): Promise<UkpnRecord[]> {
  const records: UkpnRecord[] = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const url = new URL(UKPN_URL);
    url.searchParams.set("limit", String(PAGE_SIZE));
    url.searchParams.set("offset", String(page * PAGE_SIZE));
    // A fixed order, so a record cannot slip between two pages.
    url.searchParams.set("order_by", "incidentreference");

    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
    if (!response.ok) throw new Error(`UK Power Networks responded ${response.status}`);
    const { total_count, results } = pageSchema.parse(await response.json());
    records.push(...results);
    if (records.length >= total_count || results.length === 0) return records;
  }
  throw new Error("UK Power Networks returned more pages of faults than expected");
}

const londonParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** A UK clock time with no zone, such as "2026-06-01T14:30:00", as an instant. Null if unreadable. */
export function fromLondonTime(local: string | null): string | null {
  if (!local) return null;
  const asUtc = Date.parse(`${local.replace(/Z$/, "")}Z`);
  if (Number.isNaN(asUtc)) return null;
  // What London's clocks showed at that instant tells us how far ahead of UTC they were.
  const shown = Object.fromEntries(londonParts.formatToParts(asUtc).map((part) => [part.type, part.value]));
  const offset =
    Date.UTC(+shown.year!, +shown.month! - 1, +shown.day!, +shown.hour!, +shown.minute!, +shown.second!) -
    Math.floor(asUtc / 1000) * 1000;
  return new Date(asUtc - offset).toISOString();
}

/** The first part of a list such as "N15 4, N17 9": enough to say where, without naming a street. */
const district = (postcodes: string | null) => postcodes?.split(/[,;]/)[0]?.trim() || null;

/** Open power cuts in our own terms. Restored faults are history, so they are left out. */
export function toOutages(records: UkpnRecord[]): Outage[] {
  const outages: Outage[] = [];
  for (const record of records) {
    const type = record.powercuttype.toLowerCase();
    if (type === "restored") continue;
    const planned = type === "planned";
    outages.push({
      id: record.incidentreference,
      kind: planned ? "planned" : "unplanned",
      startedAt: fromLondonTime(planned ? (record.planneddate ?? record.receiveddate) : record.receiveddate),
      estimatedRestoreAt: fromLondonTime(record.estimatedrestorationdate),
      customers: Math.max(record.nocustomeraffected ?? 0, planned ? (record.noplannedcustomers ?? 0) : 0, 0),
      area: district(record.postcodesaffected),
      position: record.geopoint,
    });
  }
  return outages.sort((a, b) => a.id.localeCompare(b.id));
}
