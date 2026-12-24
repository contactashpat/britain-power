import type { ParliamentLatest } from "@britain-power/api-contract";
import { describe, expect, it } from "vitest";
import { balance, billPlace, chamber, dayOf, formatDay, formatMoment, outcomeOf, seatingOrder } from "./parliament";

type Party = NonNullable<ParliamentLatest["seats"]>["parties"][number];
const party = (name: string, seats: number, role: Party["role"] = "other"): Party => ({ id: seats, name, abbreviation: name, colour: null, seats, role });

describe("chamber", () => {
  it("has exactly one place for every seat, inside the picture", () => {
    for (const total of [1, 2, 7, 60, 129, 650, 800]) {
      const { seats, width, height, dot } = chamber(total);
      expect(seats).toHaveLength(total);
      expect(dot).toBeGreaterThan(0);
      for (const seat of seats) {
        expect(seat.x).toBeGreaterThanOrEqual(dot);
        expect(seat.x).toBeLessThanOrEqual(width - dot);
        expect(seat.y).toBeGreaterThanOrEqual(dot);
        expect(seat.y).toBeLessThanOrEqual(height);
      }
    }
  });

  it("runs from the left end round to the right, mirrored about the middle", () => {
    const { seats, width } = chamber(650);
    expect(seats[0]!.x).toBeLessThan(width / 4);
    expect(seats.at(-1)!.x).toBeGreaterThan((width * 3) / 4);
    expect(seats[0]!.x + seats.at(-1)!.x).toBeCloseTo(width, 0);
  });

  it("never puts two seats on top of each other", () => {
    const { seats, dot } = chamber(650);
    for (let a = 0; a < seats.length; a++)
      for (let b = a + 1; b < seats.length; b++)
        expect(Math.hypot(seats[a]!.x - seats[b]!.x, seats[a]!.y - seats[b]!.y)).toBeGreaterThan(dot * 1.9);
  });

  it("draws nothing for an empty house", () => {
    expect(chamber(0).seats).toEqual([]);
  });
});

describe("the seats", () => {
  const parties = [party("B", 118, "opposition"), party("A", 405, "government"), party("D", 55), party("C", 72)];
  const seats = { asOf: "2026-12-24", total: 650, parties };

  it("seats the government first, then the rest by size", () => {
    expect(seatingOrder(parties).map((each) => each.name)).toEqual(["A", "B", "C", "D"]);
  });

  it("works out what a majority takes and how big the government's is", () => {
    expect(balance(seats)).toMatchObject({ governmentSeats: 405, needed: 326, majority: 160 });
  });

  it("shows a government outnumbered as a negative majority", () => {
    const hung = { ...seats, parties: [party("A", 300, "government"), party("B", 350)] };
    expect(balance(hung).majority).toBe(-50);
  });
});

describe("words", () => {
  it("calls a vote by its result", () => {
    expect(outcomeOf({ ayes: 275, noes: 2 })).toBe("agreed");
    expect(outcomeOf({ ayes: 100, noes: 300 })).toBe("rejected");
    expect(outcomeOf({ ayes: 10, noes: 10 })).toBe("tied");
  });

  const bill = { id: 1, title: "X", originatingHouse: "Commons", updatedAt: "2026-12-24T12:00:00.000Z", nextSitting: null };
  it("says where a bill is", () => {
    expect(billPlace({ ...bill, currentHouse: "Lords", stage: "Report stage", isAct: false })).toBe("In the Lords · Report stage");
    expect(billPlace({ ...bill, currentHouse: "Unassigned", stage: null, isAct: false })).toBe("Between the two Houses");
    expect(billPlace({ ...bill, currentHouse: "Unassigned", stage: "Royal Assent", isAct: true })).toBe("Now law");
  });

  it("writes days and moments on Westminster's clock", () => {
    expect(formatDay("2027-01-05")).toBe("Tue 5 Jan");
    expect(formatMoment("2026-07-16T19:18:00.000Z")).toBe("16 Jul, 20:18");
    expect(dayOf("2026-07-15T23:30:00.000Z")).toBe("2026-07-16");
  });
});
