import {
  parliamentBillsUpdated,
  parliamentBusinessUpdated,
  parliamentDivisionsUpdated,
  parliamentPetitionsUpdated,
  parliamentSeatsUpdated,
} from "@britain-power/events";
import { pollEvery, runService } from "@britain-power/service-kit";
import { z } from "zod";
import {
  fetchBills,
  fetchCalendar,
  fetchDivisions,
  fetchParties,
  fetchPetitions,
  londonDay,
  toBills,
  toBusiness,
  toDivisions,
  toPetitions,
  toSeats,
} from "./uk-parliament.ts";

const minutes = (n: number) => n * 60_000;

const config = z
  .object({
    /** Votes are published within minutes of being counted. */
    VOTES_INTERVAL_MS: z.coerce.number().int().positive().default(minutes(10)),
    /** Signatures arrive all day. */
    PETITIONS_INTERVAL_MS: z.coerce.number().int().positive().default(minutes(15)),
    BILLS_INTERVAL_MS: z.coerce.number().int().positive().default(minutes(30)),
    BUSINESS_INTERVAL_MS: z.coerce.number().int().positive().default(minutes(60)),
    /** Seats change only at a by-election or when an MP changes party. */
    SEATS_INTERVAL_MS: z.coerce.number().int().positive().default(minutes(360)),
    /** How many days of the Commons' diary to read ahead: long enough to see past a recess. */
    BUSINESS_DAYS_AHEAD: z.coerce.number().int().positive().default(21),
  })
  .parse(process.env);

const DAY_MS = 86_400_000;
/** The start of the current minute: near enough for "when we looked", and the same for a retry. */
const thisMinute = () => new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString();

await runService("ingest-parliament", async (ctx) => {
  await Promise.all([
    pollEvery(ctx, { name: "seats in the Commons", intervalMs: config.SEATS_INTERVAL_MS }, async () => {
      const asOf = londonDay(Date.now());
      const seats = toSeats(await fetchParties(asOf, ctx.signal), asOf);
      await ctx.publish(parliamentSeatsUpdated, seats, { dedupeKey: `parliament-seats|${asOf}` });
      ctx.log("published seats", { asOf, parties: seats.parties.length });
    }),

    pollEvery(ctx, { name: "votes in the Commons", intervalMs: config.VOTES_INTERVAL_MS }, async () => {
      const divisions = toDivisions(await fetchDivisions(25, ctx.signal));
      if (divisions.length === 0) return;
      await ctx.publish(parliamentDivisionsUpdated, { divisions }, { dedupeKey: `parliament-divisions|${divisions[0]!.id}` });
      ctx.log("published votes", { count: divisions.length, newest: divisions[0]!.heldAt });
    }),

    pollEvery(ctx, { name: "bills", intervalMs: config.BILLS_INTERVAL_MS }, async () => {
      const bills = toBills(await fetchBills(40, ctx.signal), londonDay(Date.now()));
      if (bills.length === 0) return;
      await ctx.publish(parliamentBillsUpdated, { bills }, { dedupeKey: `parliament-bills|${bills[0]!.id}|${bills[0]!.updatedAt}` });
      ctx.log("published bills", { count: bills.length, newest: bills[0]!.updatedAt });
    }),

    pollEvery(ctx, { name: "petitions", intervalMs: config.PETITIONS_INTERVAL_MS }, async () => {
      const observedAt = thisMinute();
      const petitions = toPetitions(await fetchPetitions(20, ctx.signal));
      await ctx.publish(parliamentPetitionsUpdated, { observedAt, petitions }, { dedupeKey: `parliament-petitions|${observedAt}` });
      ctx.log("published petitions", { count: petitions.length });
    }),

    pollEvery(ctx, { name: "Commons business", intervalMs: config.BUSINESS_INTERVAL_MS }, async () => {
      const observedAt = thisMinute();
      const [from, to] = [londonDay(Date.now()), londonDay(Date.now() + config.BUSINESS_DAYS_AHEAD * DAY_MS)];
      const items = toBusiness(await fetchCalendar(from, to, ctx.signal));
      await ctx.publish(parliamentBusinessUpdated, { observedAt, items }, { dedupeKey: `parliament-business|${observedAt}` });
      ctx.log("published Commons business", { from, to, count: items.length });
    }),
  ]);
});
