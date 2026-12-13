import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runSqlMigrations, startTestPostgres, type TestPostgresHandle } from "./postgres.js";

describe("startTestPostgres (M0-T02)", () => {
  let db: TestPostgresHandle;

  beforeAll(async () => {
    db = await startTestPostgres();
  }, 60_000);

  afterAll(async () => {
    if (db) {
      await db.stop();
    }
  }, 30_000);

  it("connects to a real PostgreSQL 16+ server with required extensions", async () => {
    const versionRes = await db.pool.query<{ server_version_num: string }>(
      "SHOW server_version_num",
    );
    const versionNum = Number(versionRes.rows[0]?.server_version_num ?? "0");
    expect(versionNum).toBeGreaterThanOrEqual(160000);

    const extRes = await db.pool.query<{ extname: string }>(
      "SELECT extname FROM pg_extension WHERE extname IN ('ltree', 'pg_trgm', 'uuid-ossp') ORDER BY extname",
    );
    expect(extRes.rows.map((row) => row.extname)).toEqual(["ltree", "pg_trgm", "uuid-ossp"]);
  });

  it("runs an empty migrations directory cleanly and idempotently", async () => {
    const emptyDir = mkdtempSync(join(tmpdir(), "lass-empty-migrations-"));
    try {
      const applied = await runSqlMigrations(db.pool, emptyDir);
      expect(applied).toEqual([]);
    } finally {
      rmSync(emptyDir, { recursive: true, force: true });
    }
  });
});
