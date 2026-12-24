import { z } from "zod";
import { defineEvent } from "./envelope.ts";

/** A calendar day, as "2026-12-24". */
const day = z.iso.date();

/** Where a party sits in relation to the government. */
export const PARTY_ROLES = ["government", "opposition", "other"] as const;
export type PartyRole = (typeof PARTY_ROLES)[number];

/** How many seats each party holds in the House of Commons on one day. */
export const parliamentSeatsUpdated = defineEvent(
  "parliament.seats.updated",
  z.object({
    asOf: day,
    parties: z
      .array(
        z.object({
          id: z.number().int(),
          name: z.string(),
          abbreviation: z.string(),
          /** The colour Parliament itself draws the party in, as "#d50000". Null when it gives none. */
          colour: z.string().regex(/^#[0-9a-f]{6}$/).nullable(),
          seats: z.number().int().positive(),
          role: z.enum(PARTY_ROLES),
        }),
      )
      .min(1),
  }),
  { durable: true },
);

/** The most recent votes ("divisions") in the House of Commons. */
export const parliamentDivisionsUpdated = defineEvent(
  "parliament.divisions.updated",
  z.object({
    divisions: z
      .array(
        z.object({
          id: z.number().int(),
          heldAt: z.iso.datetime(),
          title: z.string(),
          ayes: z.number().int().nonnegative(),
          noes: z.number().int().nonnegative(),
        }),
      )
      .min(1),
  }),
  { durable: true },
);

/** The bills (proposed laws) Parliament has most recently moved forward. */
export const parliamentBillsUpdated = defineEvent(
  "parliament.bills.updated",
  z.object({
    bills: z
      .array(
        z.object({
          id: z.number().int(),
          title: z.string(),
          /** Which House has the bill now, in Parliament's words: Commons, Lords or Unassigned. */
          currentHouse: z.string(),
          originatingHouse: z.string(),
          /** The stage it has reached, such as "2nd reading". Null before its first. */
          stage: z.string().nullable(),
          isAct: z.boolean(),
          updatedAt: z.iso.datetime(),
          /** The next day it is due to be considered. Null when none is set. */
          nextSitting: day.nullable(),
        }),
      )
      .min(1),
  }),
  { durable: true },
);

/** The open public petitions with the most signatures, as one list that replaces the one before. */
export const parliamentPetitionsUpdated = defineEvent(
  "parliament.petitions.updated",
  z.object({
    observedAt: z.iso.datetime(),
    petitions: z.array(
      z.object({
        id: z.number().int(),
        /** What the petition asks for. */
        action: z.string(),
        signatures: z.number().int().nonnegative(),
        closesOn: day.nullable(),
        governmentResponded: z.boolean(),
        /** The day Parliament debated it or is due to. Null when none is set. */
        debateOn: day.nullable(),
      }),
    ),
  }),
  { durable: true },
);

/** What the House of Commons is due to do over the coming days, as one list that replaces the one before. */
export const parliamentBusinessUpdated = defineEvent(
  "parliament.business.updated",
  z.object({
    observedAt: z.iso.datetime(),
    items: z.array(
      z.object({
        id: z.number().int(),
        date: day,
        /** "14:30" in London time. Null when it follows whatever comes before it. */
        startTime: z.string().regex(/^\d{2}:\d{2}$/).nullable(),
        /** Main Chamber or Westminster Hall. */
        place: z.string(),
        /** The kind of business, such as "Oral questions". */
        kind: z.string(),
        title: z.string(),
        /** Its place in the day's running order within its room. */
        order: z.number().int(),
      }),
    ),
  }),
  { durable: true },
);
