import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Pool } from "pg";

export function getDefaultMigrationsDir(): string {
  const direct = fileURLToPath(new URL("../migrations", import.meta.url));
  if (existsSync(direct)) {
    return direct;
  }
  return fileURLToPath(new URL("../../migrations", import.meta.url));
}

export async function migrateDatabase(
  pool: Pool,
  migrationsDir: string = getDefaultMigrationsDir(),
): Promise<string[]> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS _lass_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);

  const files = readdirSync(migrationsDir)
    .filter((file) => file.endsWith(".sql"))
    .sort();

  const existing = await pool.query<{ filename: string }>("SELECT filename FROM _lass_migrations");
  const applied = new Set(existing.rows.map((row) => row.filename));
  const newlyApplied: string[] = [];

  for (const filename of files) {
    if (applied.has(filename)) {
      continue;
    }
    const sqlText = readFileSync(join(migrationsDir, filename), "utf8");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(sqlText);
      await client.query("INSERT INTO _lass_migrations (filename) VALUES ($1)", [filename]);
      await client.query("COMMIT");
      newlyApplied.push(filename);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }

  return newlyApplied;
}
