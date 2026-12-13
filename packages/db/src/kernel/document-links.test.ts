import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DOCSTATUS, DomainError } from "@lass/core";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import { createDb, documents, inTenantTransaction, migrateDatabase, tenants } from "../index.js";
import {
  assertNoActiveLinkedDocuments,
  createDocumentLink,
  findActiveLinkedDocuments,
} from "./document-links.js";

describe("document_link & LINKED_DOCUMENTS guard (M1-T10, §4.2, §4.10)", () => {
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

  it("blocks cancelling source doc when a submitted target doc links to it, and allows after target is cancelled", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const ownerId = randomUUID();

    const { soId, dnId } = await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "link-t1", name: "Link T1" });
      const [so] = await tx
        .insert(documents)
        .values({
          tenantId,
          doctype: "Sales Order",
          name: "SO-2026-00001",
          docstatus: DOCSTATUS.SUBMITTED,
          ownerId,
          title: "SO 1",
        })
        .returning();
      const [dn] = await tx
        .insert(documents)
        .values({
          tenantId,
          doctype: "Delivery Note",
          name: "DN-2026-00001",
          docstatus: DOCSTATUS.SUBMITTED,
          ownerId,
          title: "DN 1",
        })
        .returning();
      if (!so || !dn) throw new Error("Expected SO & DN");

      await createDocumentLink(tx, {
        tenantId,
        fromDoctype: "Sales Order",
        fromId: so.id,
        toDoctype: "Delivery Note",
        toId: dn.id,
        qty: "10.0000",
        amount: "1000.0000",
      });

      return { soId: so.id, dnId: dn.id };
    });

    // Active submitted Delivery Note blocks cancelling Sales Order
    await expect(
      inTenantTransaction(db, tenantId, (tx) =>
        assertNoActiveLinkedDocuments(tx, "Sales Order", soId),
      ),
    ).rejects.toSatisfy((err: unknown) => {
      if (!(err instanceof DomainError)) return false;
      expect(err.code).toBe("LINKED_DOCUMENTS");
      expect(err.details).toEqual([{ doctype: "Delivery Note", id: dnId, name: "DN-2026-00001" }]);
      return true;
    });

    // After cancelling Delivery Note (docstatus=2), Sales Order has 0 active links
    await inTenantTransaction(db, tenantId, async (tx) => {
      await tx
        .update(documents)
        .set({ docstatus: DOCSTATUS.CANCELLED })
        .where(eq(documents.id, dnId));

      const remaining = await findActiveLinkedDocuments(tx, "Sales Order", soId);
      expect(remaining).toEqual([]);
      await expect(assertNoActiveLinkedDocuments(tx, "Sales Order", soId)).resolves.toBeUndefined();
    });
  });
});
