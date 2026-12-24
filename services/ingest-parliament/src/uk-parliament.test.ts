import {
  parliamentBillsUpdated,
  parliamentBusinessUpdated,
  parliamentDivisionsUpdated,
  parliamentPetitionsUpdated,
  parliamentSeatsUpdated,
} from "@britain-power/events";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  londonDay,
  londonTime,
  toBills,
  toBusiness,
  toDivisions,
  toPetitions,
  toSeats,
  type Bills,
  type Calendar,
  type Divisions,
  type Parties,
  type Petitions,
} from "./uk-parliament.ts";

// Real answers, saved on 24 December 2026.
const fixture = <T>(name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8")) as T;
const valid = (event: { schema: { shape: { data: { safeParse(data: unknown): { success: boolean } } } } }, data: unknown) =>
  event.schema.shape.data.safeParse(data).success;

describe("London time", () => {
  it("is universal time in winter and an hour ahead of it in summer", () => {
    expect(londonTime("2026-12-16T20:18:00")).toBe("2026-12-16T20:18:00.000Z");
    expect(londonTime("2026-07-16T20:18:00")).toBe("2026-07-16T19:18:00.000Z");
  });

  it("copes with fractions of a second and a date alone", () => {
    expect(londonTime("2026-12-24T12:33:40.5361989")).toBe("2026-12-24T12:33:40.000Z");
    expect(londonTime("2026-07-16")).toBe("2026-07-15T23:00:00.000Z");
  });

  it("knows the day in London just after a summer midnight", () => {
    expect(londonDay(Date.parse("2026-07-15T23:30:00Z"))).toBe("2026-07-16");
  });
});

describe("toSeats", () => {
  const seats = toSeats(fixture<Parties>("parties"), "2026-12-24");

  it("reads a real answer", () => {
    expect(valid(parliamentSeatsUpdated, seats)).toBe(true);
    expect(seats.parties.reduce((sum, party) => sum + party.seats, 0)).toBe(650);
  });

  it("says who governs and who opposes", () => {
    expect(seats.parties.filter((party) => party.role === "government").map((party) => party.name)).toEqual(["Labour"]);
    expect(seats.parties.find((party) => party.role === "opposition")?.name).toBe("Conservative");
  });

  it("keeps Parliament's colours, and copes with a party that has none", () => {
    expect(seats.parties.find((party) => party.name === "Labour")?.colour).toBe("#d50000");
    expect(seats.parties.find((party) => party.name === "Speaker")?.colour).toBeNull();
  });
});

describe("toDivisions", () => {
  it("reads a real answer", () => {
    const divisions = toDivisions(fixture<Divisions>("divisions"));
    expect(valid(parliamentDivisionsUpdated, { divisions })).toBe(true);
    expect(divisions[0]).toMatchObject({ id: 2537, heldAt: "2026-12-16T20:18:00.000Z", ayes: 275, noes: 2 });
  });
});

describe("toBills", () => {
  const bills = toBills(fixture<Bills>("bills"), "2026-12-24");

  it("reads a real answer", () => {
    expect(valid(parliamentBillsUpdated, { bills })).toBe(true);
    expect(bills[0]).toMatchObject({ title: "Health Bill", currentHouse: "Lords", stage: "Report stage", nextSitting: "2027-01-11" });
  });

  it("has no next sitting once the sittings are all in the past", () => {
    expect(toBills(fixture<Bills>("bills"), "2028-01-01")[0]!.nextSitting).toBeNull();
  });
});

describe("toPetitions", () => {
  it("reads a real answer, most signed first, without the names of the people who started them", () => {
    const petitions = toPetitions(fixture<Petitions>("petitions"));
    expect(valid(parliamentPetitionsUpdated, { observedAt: "2026-12-24T20:00:00.000Z", petitions })).toBe(true);
    expect(petitions[0]!.signatures).toBeGreaterThanOrEqual(petitions[1]!.signatures);
    expect(petitions[0]!.governmentResponded).toBe(true);
    expect(JSON.stringify(petitions)).not.toContain("creator");
  });
});

describe("toBusiness", () => {
  const items = toBusiness(fixture<Calendar>("calendar"));

  it("reads a real answer and leaves committee meetings out", () => {
    expect(valid(parliamentBusinessUpdated, { observedAt: "2026-12-24T20:00:00.000Z", items })).toBe(true);
    expect(items.length).toBe(8);
    expect(new Set(items.map((item) => item.place))).toEqual(new Set(["Main Chamber", "Westminster Hall"]));
  });

  it("puts each room's day in running order", () => {
    for (let index = 1; index < items.length; index++) {
      const [before, after] = [items[index - 1]!, items[index]!];
      if (before.date === after.date && before.place === after.place) expect(after.order).toBeGreaterThanOrEqual(before.order);
    }
  });

  it("names business with no description by its kind, and drops what is cancelled", () => {
    const event = { Id: 1, StartDate: "2027-01-06T00:00:00", StartTime: "12:00", Description: null, Type: "Main Chamber", Category: "Prime Minister's Question Time", SortOrder: 2 };
    expect(toBusiness([event, { ...event, Id: 2, CancelledDate: "2027-01-05T00:00:00" }])).toEqual([
      { id: 1, date: "2027-01-06", startTime: "12:00", place: "Main Chamber", kind: "Prime Minister's Question Time", title: "Prime Minister's Question Time", order: 2 },
    ]);
  });
});
