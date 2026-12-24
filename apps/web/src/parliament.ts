import type { ParliamentLatest } from "@britain-power/api-contract";

type Party = NonNullable<ParliamentLatest["seats"]>["parties"][number];

/** Drawn for a party Parliament gives no colour, such as the Speaker. */
export const NO_PARTY_COLOUR = "#8a8a8a";

export interface Seat {
  x: number;
  y: number;
}

export interface Chamber {
  width: number;
  height: number;
  /** The radius to draw each seat with. */
  dot: number;
  /** One per seat, running round the horseshoe from its left end to its right. */
  seats: Seat[];
}

const WIDTH = 400;
const MARGIN = 8;
/** The innermost row's radius as a share of the outermost: the open floor in the middle. */
const INNER = 0.38;

/**
 * Seats laid out as a half-circle of rows, the way parliaments are usually
 * drawn. It is a picture of numbers, not of the room: the real chamber has
 * two sides facing each other, and fewer seats than members.
 *
 * Rows are spaced as far apart as the seats within them, and each row gets
 * seats in proportion to its length. The seats come back in order of angle,
 * so handing them out party by party gives each party a wedge.
 */
export function chamber(total: number): Chamber {
  const outer = WIDTH / 2 - MARGIN;
  const inner = outer * INNER;
  const height = outer + 2 * MARGIN;
  if (total <= 0) return { width: WIDTH, height, dot: 0, seats: [] };

  // The number of rows at which the gap between rows best matches the gap between seats.
  let rows = 1;
  let best = Infinity;
  for (let candidate = 1; candidate <= 30; candidate++) {
    const step = candidate > 1 ? (outer - inner) / (candidate - 1) : outer - inner;
    const along = (Math.PI * ((outer + inner) / 2) * candidate) / total;
    if (Math.abs(step - along) < best) [best, rows] = [Math.abs(step - along), candidate];
  }
  const step = rows > 1 ? (outer - inner) / (rows - 1) : 0;
  const radii = Array.from({ length: rows }, (_, row) => (rows > 1 ? inner + row * step : (outer + inner) / 2));

  // Seats per row in proportion to its radius; leftovers go to the rows owed the largest fraction.
  const sum = radii.reduce((a, b) => a + b, 0);
  const exact = radii.map((radius) => (total * radius) / sum);
  const counts = exact.map(Math.floor);
  const owed = exact.map((value, row) => ({ row, fraction: value - Math.floor(value) })).sort((a, b) => b.fraction - a.fraction);
  for (let spare = total - counts.reduce((a, b) => a + b, 0), index = 0; spare > 0; spare--, index++) counts[owed[index]!.row]!++;

  const placed = radii.flatMap((radius, row) =>
    Array.from({ length: counts[row]! }, (_, index) => {
      const turn = (index + 0.5) / counts[row]!;
      return { turn, radius, x: WIDTH / 2 - radius * Math.cos(Math.PI * turn), y: outer + MARGIN - radius * Math.sin(Math.PI * turn) };
    }),
  );
  placed.sort((a, b) => a.turn - b.turn || a.radius - b.radius);
  const along = (Math.PI * sum) / total;
  return {
    width: WIDTH,
    height,
    // Capped so that a house of a handful of seats is not drawn as a few huge blobs.
    dot: Math.min((rows > 1 ? Math.min(step, along) : along) * 0.4, MARGIN),
    seats: placed.map(({ x, y }) => ({ x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 })),
  };
}

/** The order parties are drawn in: the government first, then everyone else, biggest first. */
export function seatingOrder(parties: Party[]): Party[] {
  return [...parties].sort((a, b) => Number(b.role === "government") - Number(a.role === "government") || b.seats - a.seats || a.name.localeCompare(b.name));
}

/**
 * The plain arithmetic of the seats. A real "working majority" is a little
 * different, because the Speaker and a few MPs do not vote; that is said on
 * the page rather than guessed at here.
 */
export function balance(seats: NonNullable<ParliamentLatest["seats"]>) {
  const government = seats.parties.filter((party) => party.role === "government");
  const governmentSeats = government.reduce((sum, party) => sum + party.seats, 0);
  return {
    government,
    governmentSeats,
    /** The fewest seats that outnumber all the rest. */
    needed: Math.floor(seats.total / 2) + 1,
    /** How many more the government has than everyone else together; negative when it has fewer. */
    majority: governmentSeats - (seats.total - governmentSeats),
  };
}

export type Outcome = "agreed" | "rejected" | "tied";
export const outcomeOf = (division: { ayes: number; noes: number }): Outcome =>
  division.ayes > division.noes ? "agreed" : division.ayes < division.noes ? "rejected" : "tied";
export const OUTCOME_LABELS: Record<Outcome, string> = { agreed: "Agreed", rejected: "Rejected", tied: "Tied" };

/** Where a bill is, in a few words. */
export function billPlace(bill: ParliamentLatest["bills"][number]): string {
  if (bill.isAct) return "Now law";
  const house = bill.currentHouse === "Commons" || bill.currentHouse === "Lords" ? `In the ${bill.currentHouse}` : "Between the two Houses";
  return bill.stage ? `${house} · ${bill.stage}` : house;
}

const count = new Intl.NumberFormat("en-GB");
export const formatCount = (n: number) => count.format(n);

// A day has no time zone, so it is formatted as the day it names wherever the reader is.
const shortDay = new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });
/** "Tue 5 Jan" for "2027-01-05". */
export const formatDay = (day: string) => shortDay.format(new Date(`${day}T00:00:00Z`));
const moment = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Europe/London" });
/** "16 Dec, 20:18" on Westminster's clock. */
export const formatMoment = (when: string) => moment.format(new Date(when));
const londonDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" });
/** The day in London at a moment, as "2026-12-16". */
export const dayOf = (when: string | number) => londonDay.format(new Date(when));
