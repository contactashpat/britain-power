import { readdir, readFile } from "node:fs/promises";
import type { Sql } from "postgres";

const MIGRATIONS_DIR = new URL("../migrations/", import.meta.url);
/** Arbitrary constant: every recorder instance must use the same one. */
const MIGRATION_LOCK_ID = 726_201;

/**
 * Apply any migration files not yet recorded, in filename order.
 * Runs in one transaction behind a lock, so two instances starting together
 * cannot both apply the same file. Returns the names it applied.
 */
export async function migrate(sql: Sql): Promise<string[]> {
  const files = (await readdir(MIGRATIONS_DIR)).filter((name) => name.endsWith(".sql")).sort();

  return sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(${MIGRATION_LOCK_ID})`;
    await tx`
      create table if not exists schema_migration (
        name       text primary key,
        applied_at timestamptz not null default now()
      )`;
    const done = new Set((await tx`select name from schema_migration`).map((row) => row.name));

    const applied: string[] = [];
    for (const name of files) {
      if (done.has(name)) continue;
      await tx.unsafe(await readFile(new URL(name, MIGRATIONS_DIR), "utf8"));
      await tx`insert into schema_migration (name) values (${name})`;
      applied.push(name);
    }
    return applied;
  });
}
