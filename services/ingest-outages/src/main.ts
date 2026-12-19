import { outagesUpdated } from "@britain-power/events";
import { pollEvery, runService } from "@britain-power/service-kit";
import { z } from "zod";
import { fetchUkpnFaults, toOutages } from "./ukpn.ts";

const config = z
  .object({
    /** Operators refresh their lists every few minutes. */
    POLL_INTERVAL_MS: z.coerce.number().int().positive().default(300_000),
  })
  .parse(process.env);

await runService("ingest-outages", async (ctx) => {
  // Each event is the operator's whole list as it stands, so there is nothing
  // to resume or backfill: the next poll after a restart is complete by itself.
  await pollEvery(ctx, { name: "UK Power Networks power cuts", intervalMs: config.POLL_INTERVAL_MS }, async () => {
    const observedAt = new Date(Math.floor(Date.now() / 60_000) * 60_000).toISOString();
    const outages = toOutages(await fetchUkpnFaults(ctx.signal));
    await ctx.publish(
      outagesUpdated,
      { operator: "ukpn", observedAt, outages },
      { dedupeKey: `ukpn|${observedAt}` },
    );
    ctx.log("published power cuts", { operator: "ukpn", count: outages.length });
  });
});
