import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import { createDb, documents, inTenantTransaction, migrateDatabase, tenants } from "../index.js";
import { syncChildRows } from "./child-table.js";

describe("Child table transactional persistence by id & idx (M1-T06, §4.2)", () => {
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

  it("inserts, updates, reorders, and deletes rows while preserving existing row IDs and createdAt", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const ownerId = randomUUID();

    const docId = await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "child-t1", name: "Child T1" });
      const [doc] = await tx
        .insert(documents)
        .values({
          tenantId,
          doctype: "Sales Invoice",
          name: "SINV-2026-00001",
          ownerId,
          title: "Invoice 1",
        })
        .returning();
      if (!doc) throw new Error("Expected document");
      return doc.id;
    });

    const initial = await inTenantTransaction(db, tenantId, (tx) =>
      syncChildRows(tx, {
        tenantId,
        parentId: docId,
        parentField: "items",
        rows: [
          { data: { item: "A", qty: "1" } },
          { data: { item: "B", qty: "2" } },
          { data: { item: "C", qty: "3" } },
        ],
      }),
    );

    expect(initial).toHaveLength(3);
    expect(initial.map((r) => r.idx)).toEqual([1, 2, 3]);
    const rowA = initial[0];
    const rowB = initial[1];
    const rowC = initial[2];
    if (!rowA || !rowB || !rowC) throw new Error("Expected 3 initial rows");

    const updated = await inTenantTransaction(db, tenantId, (tx) =>
      syncChildRows(tx, {
        tenantId,
        parentId: docId,
        parentField: "items",
        rows: [
          { id: rowC.id, data: { item: "C", qty: "3" } },
          { id: rowA.id, data: { item: "A-edited", qty: "10" } },
          { data: { item: "D", qty: "4" } },
        ],
      }),
    );

    expect(updated).toHaveLength(3);
    expect(updated.map((r) => r.idx)).toEqual([1, 2, 3]);

    expect(updated[0]?.id).toBe(rowC.id);
    expect(updated[0]?.createdAt.getTime()).toBe(rowC.createdAt.getTime());

    expect(updated[1]?.id).toBe(rowA.id);
    expect(updated[1]?.createdAt.getTime()).toBe(rowA.createdAt.getTime());
    expect(updated[1]?.data).toEqual({ item: "A-edited", qty: "10" });

    expect(updated.some((r) => r.id === rowB.id)).toBe(false);
    expect(updated[2]?.id).not.toBe(rowA.id);
    expect(updated[2]?.id).not.toBe(rowC.id);
    expect(updated[2]?.data).toEqual({ item: "D", qty: "4" });

    // Rejects unknown/foreign row ID
    await expect(
      inTenantTransaction(db, tenantId, (tx) =>
        syncChildRows(tx, {
          tenantId,
          parentId: docId,
          parentField: "items",
          rows: [{ id: randomUUID(), data: { item: "Forged" } }],
        }),
      ),
    ).rejects.toThrow();
  });
});
