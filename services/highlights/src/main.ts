import { economyIndicatorUpdated, financesIndicatorUpdated, healthIndicatorUpdated, highlightNoticed } from "@britain-power/events";
import { runService } from "@britain-power/service-kit";
import postgres from "postgres";
import { z } from "zod";
import { notice, type Series } from "./notice.ts";
import { fingerprintOf, isNews, keyOf, markPublished, prepare, remember } from "./store.ts";

const config = z
  .object({
    DATABASE_URL: z.string().default("postgres://power:power@localhost:5432/power"),
  })
  .parse(process.env);

const sql = postgres(config.DATABASE_URL, { onnotice: () => {} });

/**
 * Listens to the figures the readers publish and says when one is worth a
 * reader's attention. The only service that both consumes and publishes:
 * its events are worked out from other events.
 */
await runService("highlights", async (ctx) => {
  await prepare(sql);

  /**
   * Events arrive at least once. A second delivery adds nothing to the
   * figures held, so it is not looked at again; and if the service stops
   * between publishing and noting that it did, the highlight is published
   * twice with the same id, which the recorder stores once.
   */
  const look = async (series: Series) => {
    const points = await remember(sql, keyOf(series), series.points);
    if (!points) return;
    const today = new Date().toISOString().slice(0, 10);
    for (const highlight of notice({ ...series, points }, today)) {
      if (!(await isNews(sql, highlight))) continue;
      await ctx.publish(highlightNoticed, highlight, { dedupeKey: `${highlight.id}|${fingerprintOf(highlight)}` });
      await markPublished(sql, highlight);
      ctx.log("noticed", { id: highlight.id, period: highlight.period, value: highlight.value });
    }
  };

  await Promise.all([
    ctx.consume(economyIndicatorUpdated, ({ data }) => look({ system: "economy", country: data.country, indicator: data.indicator, frequency: data.frequency, points: data.points })),
    // The health figures are England's and the public finances the UK's; both are filed under Britain.
    ctx.consume(healthIndicatorUpdated, ({ data }) => look({ system: "health", country: "GB", indicator: data.indicator, frequency: data.frequency, points: data.points })),
    ctx.consume(financesIndicatorUpdated, ({ data }) => look({ system: "finances", country: "GB", indicator: data.indicator, frequency: "monthly", points: data.points })),
  ]);
});
