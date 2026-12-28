import { COUNTRIES, ECONOMY_INDICATORS, FINANCES_INDICATORS, HEALTH_INDICATORS } from "@britain-power/events";
import {
  frequencySchema,
  gasHistorySchema,
  gasLatestSchema,
  generationHistorySchema,
  latestGenerationSchema,
  latestMarketSchema,
  marketHistorySchema,
  outagesSchema,
  rainHistorySchema,
  stationOutputSchema,
  statusSchema,
  waterLatestSchema,
  weatherLatestSchema,
  europeLatestSchema,
  parliamentLatestSchema,
  economyHistorySchema,
  economyLatestSchema,
  financesHistorySchema,
  financesLatestSchema,
  highlightsSchema,
  healthHistorySchema,
  healthLatestSchema,
} from "@britain-power/api-contract";
import { runService, SpanKind, traceFrom, withSpan } from "@britain-power/service-kit";
import { serve } from "@hono/node-server";
import { Hono } from "hono";
import postgres from "postgres";
import { z } from "zod";
import { economyHistory, economyLatest } from "./economy.ts";
import { financesHistory, financesLatest } from "./finances.ts";
import { healthHistory, healthLatest } from "./health.ts";
import { highlights } from "./highlights.ts";
import { parliamentLatest } from "./parliament.ts";
import { watchServices } from "./status.ts";
import {
  frequency,
  gasHistory,
  gasLatest,
  generationHistory,
  latestGeneration,
  latestMarket,
  marketHistory,
  outages,
  rainHistory,
  stationOutput,
  waterLatest,
  weatherLatest,
  europeLatest,
} from "./queries.ts";

const config = z
  .object({
    DATABASE_URL: z.string().default("postgres://power:power@localhost:5432/power"),
    PORT: z.coerce.number().int().positive().default(4000),
  })
  .parse(process.env);

const sql = postgres(config.DATABASE_URL);
const hoursSchema = z.coerce.number().int().positive().catch(24);
/** Britain unless another country is named. */
const countryQuery = z.enum(COUNTRIES).default("GB");
const economyHistoryQuery = z.object({ country: countryQuery, indicator: z.enum(ECONOMY_INDICATORS), from: z.iso.date().optional() });
const financesHistoryQuery = z.object({ indicator: z.enum(FINANCES_INDICATORS), from: z.iso.date().optional() });
const healthHistoryQuery = z.object({ indicator: z.enum(HEALTH_INDICATORS), from: z.iso.date().optional() });

await runService("api", async (ctx) => {
  const app = new Hono();
  const serviceStatus = watchServices(ctx);

  // One span per request, joined to the caller's trace when it sends one.
  app.use("/v1/*", (c, next) =>
    withSpan(
      `${c.req.method} ${c.req.path}`,
      { kind: SpanKind.SERVER, parent: traceFrom((name) => c.req.header(name)) },
      next,
    ),
  );

  // Answered from memory, so it still works when the database does not.
  app.get("/v1/status", (c) => c.json(statusSchema.parse(serviceStatus())));

  app.get("/healthz", async (c) => {
    await sql`select 1`;
    return c.json({ status: "ok" });
  });

  app.get("/v1/generation/latest", async (c) => {
    const latest = await latestGeneration(sql);
    if (!latest) return c.json({ error: "No readings recorded yet" }, 404);
    return c.json(latestGenerationSchema.parse(latest));
  });

  app.get("/v1/generation/history", async (c) => {
    const hours = hoursSchema.parse(c.req.query("hours"));
    return c.json(generationHistorySchema.parse(await generationHistory(sql, hours)));
  });

  app.get("/v1/generation/stations", async (c) => c.json(stationOutputSchema.parse(await stationOutput(sql))));

  app.get("/v1/grid/frequency", async (c) => {
    const minutes = z.coerce.number().int().positive().catch(60).parse(c.req.query("minutes"));
    return c.json(frequencySchema.parse(await frequency(sql, minutes)));
  });

  app.get("/v1/gas/latest", async (c) => c.json(gasLatestSchema.parse(await gasLatest(sql))));

  app.get("/v1/gas/history", async (c) => {
    const hours = hoursSchema.parse(c.req.query("hours"));
    return c.json(gasHistorySchema.parse(await gasHistory(sql, hours)));
  });

  app.get("/v1/economy/latest", async (c) => {
    const country = countryQuery.safeParse(c.req.query("country"));
    if (!country.success) return c.json({ error: `Give a country the site follows: ${COUNTRIES.join(", ")}` }, 400);
    return c.json(economyLatestSchema.parse(await economyLatest(sql, country.data)));
  });
  app.get("/v1/economy/history", async (c) => {
    const asked = economyHistoryQuery.safeParse({ country: c.req.query("country"), indicator: c.req.query("indicator"), from: c.req.query("from") });
    if (!asked.success) return c.json({ error: "Give an indicator, and optionally a from date such as 2010-01-01" }, 400);
    const history = await economyHistory(sql, asked.data.country, asked.data.indicator, asked.data.from ?? null);
    if (!history) return c.json({ error: "No figures recorded for that measure yet" }, 404);
    return c.json(economyHistorySchema.parse(history));
  });

  app.get("/v1/highlights", async (c) => c.json(highlightsSchema.parse(await highlights(sql))));

  app.get("/v1/finances/latest", async (c) => c.json(financesLatestSchema.parse(await financesLatest(sql))));

  app.get("/v1/finances/history", async (c) => {
    const asked = financesHistoryQuery.safeParse({ indicator: c.req.query("indicator"), from: c.req.query("from") });
    if (!asked.success) return c.json({ error: "Give an indicator, and optionally a from date such as 2010-01-01" }, 400);
    const history = await financesHistory(sql, asked.data.indicator, asked.data.from ?? null);
    if (!history) return c.json({ error: "No figures recorded for that measure yet" }, 404);
    return c.json(financesHistorySchema.parse(history));
  });

  app.get("/v1/health/latest", async (c) => c.json(healthLatestSchema.parse(await healthLatest(sql))));

  app.get("/v1/health/history", async (c) => {
    const asked = healthHistoryQuery.safeParse({ indicator: c.req.query("indicator"), from: c.req.query("from") });
    if (!asked.success) return c.json({ error: "Give an indicator, and optionally a from date such as 2010-01-01" }, 400);
    const history = await healthHistory(sql, asked.data.indicator, asked.data.from ?? null);
    if (!history) return c.json({ error: "No figures recorded for that measure yet" }, 404);
    return c.json(healthHistorySchema.parse(history));
  });

  app.get("/v1/parliament/latest", async (c) => c.json(parliamentLatestSchema.parse(await parliamentLatest(sql))));

  app.get("/v1/europe/latest", async (c) => c.json(europeLatestSchema.parse(await europeLatest(sql))));

  app.get("/v1/weather/latest", async (c) => c.json(weatherLatestSchema.parse(await weatherLatest(sql))));

  app.get("/v1/water/latest", async (c) => c.json(waterLatestSchema.parse(await waterLatest(sql))));

  app.get("/v1/water/rain", async (c) => {
    const hours = hoursSchema.parse(c.req.query("hours"));
    return c.json(rainHistorySchema.parse(await rainHistory(sql, hours)));
  });

  app.get("/v1/outages", async (c) => c.json(outagesSchema.parse(await outages(sql))));

  app.get("/v1/market/latest", async (c) => c.json(latestMarketSchema.parse(await latestMarket(sql))));

  app.get("/v1/market/history", async (c) => {
    const hours = hoursSchema.parse(c.req.query("hours"));
    return c.json(marketHistorySchema.parse(await marketHistory(sql, hours)));
  });

  app.onError((error, c) => {
    ctx.log("request failed", { path: c.req.path, error: String(error) });
    return c.json({ error: "Internal error" }, 500);
  });

  const server = serve({ fetch: app.fetch, port: config.PORT }, (info) =>
    ctx.log("listening", { port: info.port }),
  );
  ctx.signal.addEventListener("abort", () => server.close(), { once: true });
});

await sql.end({ timeout: 5 });
