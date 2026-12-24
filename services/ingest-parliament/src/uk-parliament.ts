import type {
  DataOf,
  PartyRole,
  parliamentBillsUpdated,
  parliamentBusinessUpdated,
  parliamentDivisionsUpdated,
  parliamentPetitionsUpdated,
  parliamentSeatsUpdated,
} from "@britain-power/events";
import { z } from "zod";

/**
 * The UK Parliament's own open data services (Open Parliament Licence), one
 * per subject, none needing a key. This file is the only place that knows
 * their addresses and field names.
 */
const MEMBERS = process.env.PARLIAMENT_MEMBERS_URL ?? "https://members-api.parliament.uk";
const VOTES = process.env.PARLIAMENT_VOTES_URL ?? "https://commonsvotes-api.parliament.uk";
const BILLS = process.env.PARLIAMENT_BILLS_URL ?? "https://bills-api.parliament.uk";
const PETITIONS = process.env.PARLIAMENT_PETITIONS_URL ?? "https://petition.parliament.uk";
const WHATS_ON = process.env.PARLIAMENT_WHATS_ON_URL ?? "https://whatson-api.parliament.uk";
const REQUEST_TIMEOUT_MS = 30_000;

async function getJson<S extends z.ZodType>(url: string, schema: S, signal?: AbortSignal): Promise<z.infer<S>> {
  const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
  const response = await fetch(url, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  if (!response.ok) throw new Error(`Parliament responded ${response.status} for ${url}`);
  return schema.parse(await response.json());
}

const london = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/**
 * Parliament writes times as the clock in Westminster showed them, with no
 * time zone: "2026-07-16T20:18:00" is 19:18 in universal time. This gives
 * the moment that clock time names.
 */
export function londonTime(local: string): string {
  const [date, time = "00:00:00"] = local.split("T");
  const asIfUtc = Date.parse(`${date}T${time.slice(0, 8)}Z`);
  if (Number.isNaN(asIfUtc)) throw new Error(`not a time: ${local}`);
  // What London's clock shows at that universal time tells us how far ahead London is.
  const parts = Object.fromEntries(london.formatToParts(asIfUtc).map((part) => [part.type, part.value]));
  const shown = Date.parse(`${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`);
  return new Date(asIfUtc - (shown - asIfUtc)).toISOString();
}

/** Today's date in London, as "2026-12-24". */
export function londonDay(now: number): string {
  const parts = Object.fromEntries(london.formatToParts(now).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

// ---- Seats ----

const partiesSchema = z.object({
  items: z.array(
    z.object({
      value: z.object({
        total: z.number(),
        party: z.object({
          id: z.number(),
          name: z.string(),
          abbreviation: z.string().nullable(),
          backgroundColour: z.string().nullable(),
          governmentType: z.number().nullable(),
        }),
      }),
    }),
  ),
});
export type Parties = z.infer<typeof partiesSchema>;

/** House 1 is the Commons. */
export const fetchParties = (asOf: string, signal?: AbortSignal) =>
  getJson(`${MEMBERS}/api/Parties/StateOfTheParties/1/${asOf}`, partiesSchema, signal);

/** Their numbers for a party's standing: 0 is in government, 3 the official opposition. */
const ROLE_OF: Record<number, PartyRole> = { 0: "government", 3: "opposition" };

export function toSeats(parties: Parties, asOf: string): DataOf<typeof parliamentSeatsUpdated> {
  return {
    asOf,
    parties: parties.items
      .map(({ value }) => ({
        id: value.party.id,
        name: value.party.name,
        abbreviation: value.party.abbreviation ?? value.party.name,
        colour: /^[0-9a-f]{6}$/i.test(value.party.backgroundColour ?? "") ? `#${value.party.backgroundColour!.toLowerCase()}` : null,
        seats: value.total,
        role: (value.party.governmentType === null ? undefined : ROLE_OF[value.party.governmentType]) ?? ("other" as const),
      }))
      .filter((party) => party.seats > 0),
  };
}

// ---- Votes ----

const divisionsSchema = z.array(
  z.object({ DivisionId: z.number(), Date: z.string(), Title: z.string(), AyeCount: z.number(), NoCount: z.number() }),
);
export type Divisions = z.infer<typeof divisionsSchema>;

/** The newest votes in the Commons, newest first. */
export const fetchDivisions = (take: number, signal?: AbortSignal) =>
  getJson(`${VOTES}/data/divisions.json/search?queryParameters.take=${take}`, divisionsSchema, signal);

export function toDivisions(divisions: Divisions): DataOf<typeof parliamentDivisionsUpdated>["divisions"] {
  return divisions.map((division) => ({
    id: division.DivisionId,
    heldAt: londonTime(division.Date),
    title: division.Title.trim(),
    ayes: division.AyeCount,
    noes: division.NoCount,
  }));
}

// ---- Bills ----

const billsSchema = z.object({
  items: z.array(
    z.object({
      billId: z.number(),
      shortTitle: z.string(),
      currentHouse: z.string(),
      originatingHouse: z.string(),
      lastUpdate: z.string(),
      isAct: z.boolean(),
      currentStage: z
        .object({
          description: z.string(),
          stageSittings: z.array(z.object({ date: z.string().nullable() })).default([]),
        })
        .nullable(),
    }),
  ),
});
export type Bills = z.infer<typeof billsSchema>;

/** The bills still alive that Parliament touched most recently, newest first. */
export const fetchBills = (take: number, signal?: AbortSignal) =>
  getJson(`${BILLS}/api/v1/Bills?SortOrder=DateUpdatedDescending&IsDefeated=false&IsWithdrawn=false&Take=${take}`, billsSchema, signal);

export function toBills(bills: Bills, today: string): DataOf<typeof parliamentBillsUpdated>["bills"] {
  return bills.items.map((bill) => {
    const upcoming = (bill.currentStage?.stageSittings ?? [])
      .flatMap((sitting) => (sitting.date ? [sitting.date.slice(0, 10)] : []))
      .filter((date) => date >= today)
      .sort();
    return {
      id: bill.billId,
      title: bill.shortTitle.trim(),
      currentHouse: bill.currentHouse,
      originatingHouse: bill.originatingHouse,
      stage: bill.currentStage?.description ?? null,
      isAct: bill.isAct,
      updatedAt: londonTime(bill.lastUpdate),
      nextSitting: upcoming[0] ?? null,
    };
  });
}

// ---- Petitions ----

const petitionsSchema = z.object({
  data: z.array(
    z.object({
      id: z.number(),
      attributes: z.object({
        action: z.string(),
        signature_count: z.number(),
        closing_date: z.string().nullable().optional(),
        government_response_at: z.string().nullable().optional(),
        scheduled_debate_date: z.string().nullable().optional(),
        debate: z.object({ debated_on: z.string().nullable().optional() }).nullable().optional(),
      }),
    }),
  ),
});
export type Petitions = z.infer<typeof petitionsSchema>;

/** Open petitions, the most signed first. The name of whoever started each is not kept. */
export const fetchPetitions = (count: number, signal?: AbortSignal) =>
  getJson(`${PETITIONS}/petitions.json?state=open&count=${count}`, petitionsSchema, signal);

export function toPetitions(petitions: Petitions): DataOf<typeof parliamentPetitionsUpdated>["petitions"] {
  return petitions.data
    .map(({ id, attributes }) => ({
      id,
      action: attributes.action.trim(),
      signatures: attributes.signature_count,
      closesOn: attributes.closing_date?.slice(0, 10) ?? null,
      governmentResponded: attributes.government_response_at != null,
      debateOn: (attributes.debate?.debated_on ?? attributes.scheduled_debate_date)?.slice(0, 10) ?? null,
    }))
    .sort((a, b) => b.signatures - a.signatures);
}

// ---- Business ----

const calendarSchema = z.array(
  z.object({
    Id: z.number(),
    StartDate: z.string(),
    StartTime: z.string().nullable(),
    CancelledDate: z.string().nullable().optional(),
    Description: z.string().nullable(),
    Type: z.string(),
    Category: z.string().nullable(),
    SortOrder: z.number().nullable(),
  }),
);
export type Calendar = z.infer<typeof calendarSchema>;

/** Everything in the Commons' diary between two days. */
export const fetchCalendar = (from: string, to: string, signal?: AbortSignal) =>
  getJson(
    `${WHATS_ON}/calendar/events/list.json?queryParameters.startDate=${from}&queryParameters.endDate=${to}&queryParameters.house=Commons`,
    calendarSchema,
    signal,
  );

/** The two rooms where MPs debate in public. Committee meetings are left out: there are dozens a week. */
const DEBATING_ROOMS = ["Main Chamber", "Westminster Hall"];

export function toBusiness(calendar: Calendar): DataOf<typeof parliamentBusinessUpdated>["items"] {
  return calendar
    .filter((event) => DEBATING_ROOMS.includes(event.Type) && !event.CancelledDate)
    .map((event) => {
      const kind = event.Category?.trim() || event.Type;
      return {
        id: event.Id,
        date: event.StartDate.slice(0, 10),
        startTime: /^\d{2}:\d{2}/.test(event.StartTime ?? "") ? event.StartTime!.slice(0, 5) : null,
        place: event.Type,
        kind,
        title: event.Description?.trim() || kind,
        order: event.SortOrder ?? 0,
      };
    })
    .sort((a, b) => a.date.localeCompare(b.date) || a.place.localeCompare(b.place) || a.order - b.order);
}
