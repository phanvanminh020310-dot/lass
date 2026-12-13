import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import { createDb, documents, inTenantTransaction, migrateDatabase, tenants } from "../index.js";
import { queryDocumentsList } from "./list-query.js";

describe("List query engine: AND/OR filter, pg_trgm search, keyset pagination, 100k < 100ms (M1-T11)", () => {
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

  it("supports AND/OR filters, trigram search, and keyset pagination without overlap", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const ownerId = randomUUID();

    await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "lq-t1", name: "LQ T1" });
      await tx.insert(documents).values([
        {
          tenantId,
          doctype: "Item",
          name: "ITM-1",
          docstatus: 0,
          ownerId,
          title: "Laptop ThinkPad X1",
        },
        {
          tenantId,
          doctype: "Item",
          name: "ITM-2",
          docstatus: 1,
          ownerId,
          title: "Monitor Dell 4K",
        },
        {
          tenantId,
          doctype: "Item",
          name: "ITM-3",
          docstatus: 1,
          ownerId,
          title: "Laptop MacBook Pro",
        },
        { tenantId, doctype: "Item", name: "ITM-4", docstatus: 2, ownerId, title: "Bàn phím cơ" },
      ]);
    });

    // OR filter: name = ITM-1 OR docstatus = 1
    const filtered = await inTenantTransaction(db, tenantId, (tx) =>
      queryDocumentsList(tx, {
        doctype: "Item",
        filter: {
          op: "or",
          conditions: [
            { field: "name", operator: "eq", value: "ITM-1" },
            { field: "docstatus", operator: "eq", value: 1 },
          ],
        },
        limit: 10,
      }),
    );
    expect(filtered.items.map((r) => r.name).sort()).toEqual(["ITM-1", "ITM-2", "ITM-3"]);

    // Search via pg_trgm ILIKE
    const searched = await inTenantTransaction(db, tenantId, (tx) =>
      queryDocumentsList(tx, { doctype: "Item", search: "Laptop" }),
    );
    expect(searched.items.map((r) => r.name).sort()).toEqual(["ITM-1", "ITM-3"]);

    // Keyset pagination across pages of size 2
    const p1 = await inTenantTransaction(db, tenantId, (tx) =>
      queryDocumentsList(tx, { doctype: "Item", limit: 2 }),
    );
    expect(p1.items).toHaveLength(2);
    expect(p1.hasMore).toBe(true);
    expect(p1.nextCursor).not.toBeNull();

    const p2 = await inTenantTransaction(db, tenantId, (tx) =>
      queryDocumentsList(tx, { doctype: "Item", limit: 2, cursor: p1.nextCursor ?? undefined }),
    );
    expect(p2.items).toHaveLength(2);
    expect(p2.hasMore).toBe(false);

    const combinedIds = new Set([...p1.items, ...p2.items].map((i) => i.id));
    expect(combinedIds.size).toBe(4);
  });

  it("queries a page from 100,000 seeded records in < 100ms using keyset index", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const ownerId = randomUUID();

    await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "lq-100k", name: "LQ 100k" });
      await tx.execute(sql`
        INSERT INTO documents (tenant_id, doctype, name, docstatus, owner_id, title, created_at)
        SELECT
          ${tenantId}::uuid,
          'Sales Invoice',
          'SINV-2026-' || lpad(gs::text, 6, '0'),
          (gs % 3)::smallint,
          ${ownerId}::uuid,
          'Hóa đơn bán hàng #' || gs::text,
          timestamp '2026-01-01 00:00:00+00' + (gs * interval '1 second')
        FROM generate_series(1, 100000) AS gs
      `);
    });

    await pg.pool.query("ANALYZE documents");

    // Warm up connection pool, then time keyset page 1 & page 2
    const t0 = performance.now();
    const page1 = await inTenantTransaction(db, tenantId, (tx) =>
      queryDocumentsList(tx, { doctype: "Sales Invoice", limit: 25 }),
    );
    const elapsed1 = performance.now() - t0;

    const t1 = performance.now();
    const page2 = await inTenantTransaction(db, tenantId, (tx) =>
      queryDocumentsList(tx, {
        doctype: "Sales Invoice",
        limit: 25,
        cursor: page1.nextCursor ?? undefined,
      }),
    );
    const elapsed2 = performance.now() - t1;

    expect(page1.items).toHaveLength(25);
    expect(page2.items).toHaveLength(25);
    expect(page1.items[0]?.name).toBe("SINV-2026-100000");
    expect(page2.items[0]?.name).toBe("SINV-2026-099975");
    expect(elapsed1).toBeLessThan(100);
    expect(elapsed2).toBeLessThan(100);
  }, 60_000);
});
