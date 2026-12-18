import { setTimeout as sleep } from "node:timers/promises";
import { generationUpdated } from "@britain-power/events";
import { runService } from "@britain-power/service-kit";
import { z } from "zod";
import { fetchFuelInst, toReadings } from "./elexon.ts";

const config = z
  .object({
    /** Elexon publishes every five minutes; polling more often finds new data sooner. */
    POLL_INTERVAL_MS: z.coerce.number().int().positive().default(120_000),
    /** How far back to fetch when starting with no history, or after a long gap. */
    BACKFILL_HOURS: z.coerce.number().positive().default(24),
  })
  .parse(process.env);

await runService("ingest-generation", async (ctx) => {
  const backfillMs = config.BACKFILL_HOURS * 60 * 60 * 1000;
  const warned = new Set<string>();

  // Resume from the last reading already on the bus, so a restart neither
  // repeats nor skips readings. The bus holds this state; the service holds none.
  const last = await ctx.lastEvent(generationUpdated);
  let lastMeasuredAt = last ? Date.parse(last.data.measuredAt) : 0;
  ctx.log("resuming", { after: last?.data.measuredAt ?? null });

  while (!ctx.signal.aborted) {
    try {
      const from = new Date(Math.max(lastMeasuredAt, Date.now() - backfillMs));
      const rows = await fetchFuelInst(from, new Date(Date.now() + 60_000), ctx.signal);
      const fresh = toReadings(rows, (code) => {
        if (warned.has(code)) return;
        warned.add(code);
        ctx.log("unknown fuel code counted as other", { code });
      }).filter((reading) => Date.parse(reading.measuredAt) > lastMeasuredAt);

      for (const reading of fresh) {
        await ctx.publish(generationUpdated, reading, { dedupeKey: reading.measuredAt });
        lastMeasuredAt = Date.parse(reading.measuredAt);
      }
      if (fresh.length > 0) {
        ctx.log("published", { count: fresh.length, latest: fresh.at(-1)?.measuredAt });
      }
    } catch (error) {
      if (ctx.signal.aborted) break;
      // The next poll is the retry: it asks again from the same point.
      ctx.log("poll failed", { error: String(error) });
    }
    await sleep(config.POLL_INTERVAL_MS, undefined, { signal: ctx.signal }).catch(() => {});
  }
});
