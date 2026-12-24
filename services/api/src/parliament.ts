import type { ParliamentLatest } from "@britain-power/api-contract";
import { PARTY_ROLES } from "@britain-power/events";
import type { Sql } from "postgres";
import { z } from "zod";

const roleSchema = z.enum(PARTY_ROLES);
const DIVISIONS_SHOWN = 12;
const BILLS_SHOWN = 12;
const PETITIONS_SHOWN = 10;
/** A list of petitions older than this is no longer "the most signed now". */
const PETITIONS_MAX_AGE_HOURS = 6;
/** The diary changes little; a day-old copy is still right about tomorrow. */
const BUSINESS_MAX_AGE_HOURS = 36;

/** Days are read as text: a date has no time zone, and should not be given one on the way out. */
export async function parliamentLatest(sql: Sql): Promise<ParliamentLatest> {
  const [parties, divisions, bills, petitions, business, reports] = await Promise.all([
    sql<{ as_of: string; party_id: number; name: string; abbreviation: string; colour: string | null; seats: number; role: string }[]>`
      select as_of::text, party_id, name, abbreviation, colour, seats, role from parliament_seats
      where as_of = (select max(as_of) from parliament_seats)
      order by seats desc, name`,
    sql<{ id: number; held_at: Date; title: string; ayes: number; noes: number }[]>`
      select * from parliament_division order by held_at desc, id desc limit ${DIVISIONS_SHOWN}`,
    sql<
      {
        id: number;
        title: string;
        current_house: string;
        originating_house: string;
        stage: string | null;
        is_act: boolean;
        updated_at: Date;
        next_sitting: string | null;
      }[]
    >`
      select id, title, current_house, originating_house, stage, is_act, updated_at,
        case when next_sitting >= (now() at time zone 'Europe/London')::date then next_sitting::text end as next_sitting
      from parliament_bill order by updated_at desc limit ${BILLS_SHOWN}`,
    sql<{ id: number; action: string; signatures: number; closes_on: string | null; government_responded: boolean; debate_on: string | null }[]>`
      select id, action, signatures, closes_on::text, government_responded, debate_on::text
      from parliament_petition order by signatures desc limit ${PETITIONS_SHOWN}`,
    // Only the first day in the diary that hasn't passed.
    sql<{ id: number; date: string; start_time: string | null; place: string; kind: string; title: string }[]>`
      select id, date::text, start_time, place, kind, title from parliament_business
      where date = (select min(date) from parliament_business where date >= (now() at time zone 'Europe/London')::date)
      order by place, sort_order, start_time nulls last`,
    sql<{ list: string; observed_at: Date; hours_old: number }[]>`
      select list, observed_at, extract(epoch from now() - observed_at) / 3600 as hours_old from parliament_report`,
  ]);
  const reportOf = new Map(reports.map((report) => [report.list, report]));
  const petitionsReport = reportOf.get("petitions");
  const petitionsCurrent = petitionsReport !== undefined && petitionsReport.hours_old <= PETITIONS_MAX_AGE_HOURS;
  const businessReport = reportOf.get("business");
  const businessCurrent = businessReport !== undefined && businessReport.hours_old <= BUSINESS_MAX_AGE_HOURS;

  return {
    seats:
      parties.length > 0
        ? {
            asOf: parties[0]!.as_of,
            total: parties.reduce((sum, party) => sum + party.seats, 0),
            parties: parties.map((party) => ({
              id: party.party_id,
              name: party.name,
              abbreviation: party.abbreviation,
              colour: party.colour,
              seats: party.seats,
              role: roleSchema.parse(party.role),
            })),
          }
        : null,
    divisions: divisions.map((row) => ({ id: row.id, heldAt: row.held_at.toISOString(), title: row.title, ayes: row.ayes, noes: row.noes })),
    bills: bills.map((row) => ({
      id: row.id,
      title: row.title,
      currentHouse: row.current_house,
      originatingHouse: row.originating_house,
      stage: row.stage,
      isAct: row.is_act,
      updatedAt: row.updated_at.toISOString(),
      nextSitting: row.next_sitting,
    })),
    petitions: {
      observedAt: petitionsReport?.observed_at.toISOString() ?? null,
      items: (petitionsCurrent ? petitions : []).map((row) => ({
        id: row.id,
        action: row.action,
        signatures: row.signatures,
        closesOn: row.closes_on,
        governmentResponded: row.government_responded,
        debateOn: row.debate_on,
      })),
    },
    nextSitting:
      businessCurrent && business.length > 0
        ? {
            date: business[0]!.date,
            items: business.map((row) => ({ id: row.id, startTime: row.start_time, place: row.place, kind: row.kind, title: row.title })),
          }
        : null,
  };
}
