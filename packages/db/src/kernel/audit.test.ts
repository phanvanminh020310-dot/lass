import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import { auditLog, createDb, inTenantTransaction, migrateDatabase, tenants } from "../index.js";
import { recordAuditLog } from "./audit.js";

describe("Append-only audit_log + diff + DB immutability trigger (M1-T09, §4.11)", () => {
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

  it("records exact old/new JSON diff and rejects UPDATE and DELETE at PostgreSQL trigger level", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const docId = randomUUID();
    const actorId = randomUUID();

    await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "audit-t1", name: "Audit T1" });
    });

    const entry = await inTenantTransaction(db, tenantId, (tx) =>
      recordAuditLog(tx, {
        tenantId,
        doctype: "Sales Invoice",
        documentId: docId,
        actorId,
        ip: "127.0.0.1",
        action: "update",
        before: { customer: "Acme", grand_total: "100.00", unchanged: "x" },
        after: { customer: "Beta Corp", grand_total: "250.50", unchanged: "x" },
      }),
    );

    expect(entry?.diff).toEqual({
      customer: { old: "Acme", new: "Beta Corp" },
      grand_total: { old: "100.00", new: "250.50" },
    });

    const rows = await inTenantTransaction(db, tenantId, (tx) =>
      tx.select().from(auditLog).where(eq(auditLog.documentId, docId)),
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.diff).toEqual(entry?.diff);

    // UPDATE rejected by PostgreSQL trigger
    await expect(
      inTenantTransaction(db, tenantId, (tx) =>
        tx.update(auditLog).set({ action: "tampered" }).where(eq(auditLog.documentId, docId)),
      ),
    ).rejects.toThrow(/append-only/i);

    // DELETE rejected by PostgreSQL trigger
    await expect(
      inTenantTransaction(db, tenantId, (tx) =>
        tx.delete(auditLog).where(eq(auditLog.documentId, docId)),
      ),
    ).rejects.toThrow(/append-only/i);
  });
});
