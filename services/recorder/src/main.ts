import { generationUpdated } from "@britain-power/events";
import { runService } from "@britain-power/service-kit";
import postgres from "postgres";
import { z } from "zod";
import { migrate } from "./migrate.ts";

const config = z
  .object({
    DATABASE_URL: z.string().default("postgres://power:power@localhost:5432/power"),
  })
  .parse(process.env);

// Timescale prints a notice per statement; they are not useful in the log.
const sql = postgres(config.DATABASE_URL, { onnotice: () => {} });

await runService("recorder", async (ctx) => {
  const applied = await migrate(sql);
  ctx.log("database ready", { migrationsApplied: applied });

  // Events arrive at least once, so the same reading can be delivered twice.
  // "on conflict do update" makes the second write a harmless overwrite.
  await ctx.consume(generationUpdated, async ({ data }) => {
    const fuels = data.fuels.map((f) => ({ measured_at: data.measuredAt, fuel: f.fuel, mw: f.mw }));
    const links = data.interconnectors.map((l) => ({
      measured_at: data.measuredAt,
      interconnector: l.id,
      mw: l.mw,
    }));

    await sql.begin(async (tx) => {
      await tx`
        insert into generation_reading ${tx(fuels)}
        on conflict (measured_at, fuel) do update set mw = excluded.mw`;
      if (links.length > 0) {
        await tx`
          insert into interconnector_reading ${tx(links)}
          on conflict (measured_at, interconnector) do update set mw = excluded.mw`;
      }
    });
  });
});

await sql.end({ timeout: 5 });
