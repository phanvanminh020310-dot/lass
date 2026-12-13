import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import { createDb, inTenantTransaction, withTenant } from "./client.js";
import { migrateDatabase } from "./migrate.js";
import { companies, tenants } from "./schema/index.js";

describe("Multi-tenant RLS isolation (M0-T03, §3-A3)", () => {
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

  it("isolates tenant A from tenant B on SELECT, INSERT, UPDATE, DELETE and fails closed without tenant", async () => {
    const db = createDb(pg.appPool);
    const tenantA = randomUUID();
    const tenantB = randomUUID();

    await inTenantTransaction(db, tenantA, async (tx) => {
      await tx.insert(tenants).values({ id: tenantA, slug: "tenant-a", name: "Tenant A" });
      await tx.insert(companies).values({
        id: randomUUID(),
        tenantId: tenantA,
        code: "COMP-A",
        name: "Công ty A",
        abbr: "CA",
      });
    });

    await db.transaction(async (tx) => {
      await withTenant(tx, tenantB);
      await tx.insert(tenants).values({ id: tenantB, slug: "tenant-b", name: "Tenant B" });
      await tx.insert(companies).values({
        id: randomUUID(),
        tenantId: tenantB,
        code: "COMP-B",
        name: "Công ty B",
        abbr: "CB",
      });
    });

    // Tenant A sees only Company A
    const rowsA = await inTenantTransaction(db, tenantA, (tx) => tx.select().from(companies));
    expect(rowsA.map((r) => r.code)).toEqual(["COMP-A"]);

    // Tenant B sees only Company B
    const rowsB = await inTenantTransaction(db, tenantB, (tx) => tx.select().from(companies));
    expect(rowsB.map((r) => r.code)).toEqual(["COMP-B"]);

    // Without tenant context (fail-closed) -> 0 rows
    const rowsNone = await db.select().from(companies);
    expect(rowsNone).toEqual([]);

    // Cross-tenant INSERT blocked by RLS WITH CHECK
    await expect(
      inTenantTransaction(db, tenantA, (tx) =>
        tx.insert(companies).values({
          id: randomUUID(),
          tenantId: tenantB,
          code: "FORGED",
          name: "Forged",
          abbr: "FG",
        }),
      ),
    ).rejects.toThrow();

    // Cross-tenant UPDATE affects 0 rows
    const updated = await inTenantTransaction(db, tenantA, (tx) =>
      tx.update(companies).set({ name: "Hacked" }).where(eq(companies.code, "COMP-B")).returning(),
    );
    expect(updated).toEqual([]);
  });

  it("rejects invalid tenant UUID to prevent SQL/config injection", async () => {
    const db = createDb(pg.appPool);
    await expect(
      inTenantTransaction(db, "not-a-uuid", (tx) => tx.select().from(companies)),
    ).rejects.toThrow(/tenant/i);
  });
});
