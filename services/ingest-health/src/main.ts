import { healthIndicatorUpdated, type DataOf } from "@britain-power/events";
import { pollEvery, runService } from "@britain-power/service-kit";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import {
  ambulanceFile,
  emergencyFiles,
  emergencyYearPages,
  fetchBytes,
  fetchText,
  PAGES,
  toAmbulanceUpdates,
  toEmergencyMonth,
  toEmergencyUpdates,
  toWaitingUpdates,
  waitingFile,
  waitingYearPages,
  type EmergencyMonth,
} from "./nhs-england.ts";
import { fetchUkhsa, toUkhsaUpdate, UKHSA_SERIES } from "./ukhsa.ts";
import { readFirstSheet } from "./xlsx.ts";

const hours = (n: number) => n * 3_600_000;

const config = z
  .object({
    /** The health agency adds a week's figures each Thursday. */
    ILLNESS_INTERVAL_MS: z.coerce.number().int().positive().default(hours(6)),
    /** NHS England publishes once a month, on a Thursday morning. */
    NHS_INTERVAL_MS: z.coerce.number().int().positive().default(hours(12)),
    /** A pause between requests to the same site, to be a polite caller. */
    GAP_MS: z.coerce.number().int().nonnegative().default(1_500),
    /** How many years the frequent read of illness levels covers: recent weeks are the ones that get revised. */
    ILLNESS_YEARS: z.coerce.number().int().positive().default(2),
    /** The agency's oldest series starts in 2015. All of it is read again once a day. */
    ILLNESS_HISTORY_FROM: z.coerce.number().int().positive().default(2015),
    HISTORY_INTERVAL_MS: z.coerce.number().int().positive().default(hours(24)),
    /** The ambulance file and the waiting-list workbook each hold their whole history, so all of it is kept. */
    NHS_YEARS: z.coerce.number().int().positive().default(100),
    /** A&E figures come as one file a month, on a page per year, so going back costs a request per month. */
    EMERGENCY_YEAR_PAGES: z.coerce.number().int().positive().default(2),
    /** Every year's page is read again once a week, for the long history. */
    EMERGENCY_HISTORY_YEAR_PAGES: z.coerce.number().int().positive().default(12),
    EMERGENCY_HISTORY_INTERVAL_MS: z.coerce.number().int().positive().default(hours(24 * 7)),
  })
  .parse(process.env);

/** The first of January, `years` before this year. */
const since = (years: number) => `${new Date().getUTCFullYear() - years}-01-01`;

await runService("ingest-health", async (ctx) => {
  const pause = () => sleep(config.GAP_MS, undefined, { signal: ctx.signal }).catch(() => {});

  // The newest figure and the count are in the key, so an unchanged series within the stream's memory is published once.
  const publish = async (updates: DataOf<typeof healthIndicatorUpdated>[]) => {
    for (const update of updates) {
      const newest = update.points.at(-1)!;
      await ctx.publish(healthIndicatorUpdated, update, {
        dedupeKey: `health|${update.indicator}|${newest.period}|${newest.value}|${update.points.length}`,
      });
    }
    ctx.log("published health figures", Object.fromEntries(updates.map((update) => [update.indicator, update.points.at(-1)!.period])));
  };

  /** Every illness series from `firstYear` to this year. */
  const readIllness = async (firstYear: number) => {
    const thisYear = new Date().getUTCFullYear();
    const failed: string[] = [];
    for (const series of UKHSA_SERIES) {
      try {
        const rows = [];
        for (let year = firstYear; year <= thisYear; year++) {
          if (ctx.signal.aborted) return;
          rows.push(...(await fetchUkhsa(series, year, ctx.signal)));
          await pause();
        }
        const update = toUkhsaUpdate(series, rows);
        if (!update) throw new Error("no figures in the answer");
        await publish([update]);
      } catch (error) {
        failed.push(series.indicator);
        ctx.log("could not read illness series", { indicator: series.indicator, error: String(error) });
      }
    }
    if (failed.length > 0) throw new Error(`could not read ${failed.join(", ")}`);
  };

  /** A&E figures from the newest `yearPages` pages of monthly files. */
  const readEmergency = async (yearPages: number) => {
    const pages = emergencyYearPages(await fetchText(PAGES.emergency, ctx.signal)).slice(0, yearPages);
    if (pages.length === 0) throw new Error("no yearly A&E pages are linked from NHS England's page");
    const months: EmergencyMonth[] = [];
    let unread = 0;
    for (const page of pages) {
      await pause();
      for (const file of emergencyFiles(await fetchText(page, ctx.signal))) {
        if (ctx.signal.aborted) return;
        await pause();
        // One unreadable month shouldn't cost the rest.
        const month = await fetchText(file, ctx.signal).then(toEmergencyMonth, () => null);
        if (month) months.push(month);
        else unread++;
      }
    }
    const updates = toEmergencyUpdates(months);
    if (updates.length === 0) throw new Error("no monthly A&E file could be read");
    await publish(updates);
    if (unread > 0) ctx.log("some A&E files could not be read", { unread, read: months.length });
  };

  await Promise.all([
    pollEvery(ctx, { name: "illness levels from the health agency", intervalMs: config.ILLNESS_INTERVAL_MS }, () =>
      readIllness(new Date().getUTCFullYear() - config.ILLNESS_YEARS + 1),
    ),
    pollEvery(ctx, { name: "illness levels, long history", intervalMs: config.HISTORY_INTERVAL_MS }, () => readIllness(config.ILLNESS_HISTORY_FROM)),

    pollEvery(ctx, { name: "ambulance response times", intervalMs: config.NHS_INTERVAL_MS }, async () => {
      const file = ambulanceFile(await fetchText(PAGES.ambulance, ctx.signal));
      if (!file) throw new Error("no ambulance file is linked from NHS England's page");
      const updates = toAmbulanceUpdates(await fetchText(file, ctx.signal), since(config.NHS_YEARS));
      if (updates.length === 0) throw new Error("the ambulance file held no figures for England");
      await publish(updates);
    }),

    pollEvery(ctx, { name: "A&E waits", intervalMs: config.NHS_INTERVAL_MS }, () => readEmergency(config.EMERGENCY_YEAR_PAGES)),
    pollEvery(ctx, { name: "A&E waits, long history", intervalMs: config.EMERGENCY_HISTORY_INTERVAL_MS }, () =>
      readEmergency(config.EMERGENCY_HISTORY_YEAR_PAGES),
    ),

    pollEvery(ctx, { name: "hospital waiting list", intervalMs: config.NHS_INTERVAL_MS }, async () => {
      // In April the new year's page exists before the workbook moves to it, so look at the year before too.
      const pages = waitingYearPages(await fetchText(PAGES.waiting, ctx.signal)).slice(0, 2);
      let file: string | null = null;
      for (const page of pages) {
        await pause();
        file = waitingFile(await fetchText(page, ctx.signal));
        if (file) break;
      }
      if (!file) throw new Error("no waiting-list workbook is linked from NHS England's pages");
      const updates = toWaitingUpdates(readFirstSheet(await fetchBytes(file, ctx.signal)), since(config.NHS_YEARS));
      if (updates.length === 0) throw new Error("the waiting-list workbook held no figures");
      await publish(updates);
    }),
  ]);
});
