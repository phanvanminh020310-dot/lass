import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import { createDb, inTenantTransaction, migrateDatabase, tenants } from "../index.js";
import { customFieldIndexName, queryByCustomField, registerCustomField } from "./custom-fields.js";

describe("Custom field JSONB + expression index verified via EXPLAIN (M1-T14, §3-A4)", () => {
  let pg: TestPostgresHandle;

  beforeAll(async () => {
    pg = await startTestPostgres();
    await migrateDatabase(pg.pool);
  }, 60_000);

  afterAll(async () => {
    if (pg) {
      await pg.stop();
    }
  }, 30_000);

  it("creates expression index for searchable custom field and Postgres planner uses it in EXPLAIN", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const ownerId = randomUUID();

    await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "cf-t1", name: "CF T1" });
      const reg = await registerCustomField(tx, pg.pool, {
        tenantId,
        doctype: "Asset",
        fieldname: "warranty_code",
        label: "Mã bảo hành",
        fieldtype: "Data",
        searchable: true,
      });
      expect(reg.indexName).toBe(customFieldIndexName("warranty_code"));

      await tx.execute(sql`
        INSERT INTO documents (tenant_id, doctype, name, owner_id, title, custom)
        SELECT
          ${tenantId}::uuid,
          'Asset',
          'AST-2026-' || lpad(gs::text, 5, '0'),
          ${ownerId}::uuid,
          'Tài sản #' || gs::text,
          jsonb_build_object('warranty_code', 'WR-' || gs::text)
        FROM generate_series(1, 5000) AS gs
      `);
    });

    await pg.pool.query("ANALYZE documents");

    // Verify query returns exact document
    const found = await inTenantTransaction(db, tenantId, (tx) =>
      queryByCustomField(tx, "Asset", "warranty_code", "WR-4242"),
    );
    expect(found).toHaveLength(1);
    expect(found[0]?.name).toBe("AST-2026-04242");

    // Verify EXPLAIN plan uses the expression index idx_docs_custom_warranty_code under RLS
    const planText = await inTenantTransaction(db, tenantId, async (tx) => {
      const explain = await tx.execute<{ "QUERY PLAN": unknown }>(sql`
        EXPLAIN (FORMAT JSON)
        SELECT id FROM documents
        WHERE tenant_id = ${tenantId}::uuid
          AND doctype = 'Asset'
          AND jsonb_custom_text(custom, 'warranty_code') = 'WR-4242'
      `);
      return JSON.stringify(explain.rows);
    });

    expect(planText).toContain("idx_docs_custom_warranty_code");
    expect(planText).toMatch(/Index Scan|Bitmap Index Scan|Index Only Scan/);
  }, 30_000);
});
