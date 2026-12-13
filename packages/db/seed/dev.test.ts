import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import {
  companies,
  createDb,
  inTenantTransaction,
  migrateDatabase,
  sites,
  tenants,
  users,
} from "../src/index.js";
import { DEV_SEED_IDS, seedDev } from "./dev.js";

describe("Dev seed idempotency (M0-T07, P6)", () => {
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

  it("seeds 1 tenant, 2 companies, 3 sites, and role-based users idempotently", async () => {
    const db = createDb(pg.appPool);

    const first = await seedDev(db);
    const second = await seedDev(db);

    expect(first).toEqual({ tenantCount: 1, companyCount: 2, siteCount: 3, userCount: 5 });
    expect(second).toEqual(first);

    await inTenantTransaction(db, DEV_SEED_IDS.tenantId, async (tx) => {
      const tenantRows = await tx.select().from(tenants);
      const companyRows = await tx.select().from(companies);
      const siteRows = await tx.select().from(sites);
      const userRows = await tx.select().from(users);

      expect(tenantRows).toHaveLength(1);
      expect(companyRows).toHaveLength(2);
      expect(siteRows).toHaveLength(3);
      expect(userRows).toHaveLength(5);

      const roles = userRows.map((u) => u.role).sort();
      expect(roles).toEqual([
        "Accounts Manager",
        "Asset Manager",
        "Sales User",
        "Stock Manager",
        "System Manager",
      ]);
    });
  });
});
