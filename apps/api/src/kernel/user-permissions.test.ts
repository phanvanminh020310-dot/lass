import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  companies,
  createDb,
  inTenantTransaction,
  migrateDatabase,
  sites,
  tenants,
  userPermissions,
} from "@lass/db";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import { buildApp } from "../app.js";
import { signAuthToken } from "../auth.js";

const TEST_JWT_SECRET = "test-only-jwt-secret-minimum-32-chars!!";

describe("User Permission SQL compiler + RLS on API list (M1-T08, §4.4)", () => {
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

  it("restricts API list so user limited to Site A never sees Site B records, honoring applyToEmpty", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const companyId = randomUUID();
    const siteA = randomUUID();
    const siteB = randomUUID();
    const adminId = randomUUID();
    const staffId = randomUUID();

    await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "up-t1", name: "UP Tenant" });
      await tx.insert(companies).values({
        id: companyId,
        tenantId,
        code: "C1",
        name: "Công ty 1",
        abbr: "C1",
      });
      await tx.insert(sites).values([
        { id: siteA, tenantId, companyId, code: "S-A", name: "Site A" },
        { id: siteB, tenantId, companyId, code: "S-B", name: "Site B" },
      ]);
      await tx.insert(userPermissions).values({
        tenantId,
        userId: staffId,
        allowDoctype: "Site",
        allowedValue: siteA,
        applyToEmpty: true,
      });
    });

    const adminToken = await signAuthToken(
      { userId: adminId, tenantId, role: "System Manager", email: "admin@up.local" },
      TEST_JWT_SECRET,
    );
    const staffToken = await signAuthToken(
      { userId: staffId, tenantId, role: "Asset Manager", email: "staff@up.local" },
      TEST_JWT_SECRET,
    );

    const app = await buildApp({ db, jwtSecret: TEST_JWT_SECRET });
    try {
      await app.inject({
        method: "POST",
        url: "/api/v1/docs/Asset",
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { title: "Laptop Site A", companyId, siteId: siteA },
      });
      await app.inject({
        method: "POST",
        url: "/api/v1/docs/Asset",
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { title: "Laptop Site B", companyId, siteId: siteB },
      });
      await app.inject({
        method: "POST",
        url: "/api/v1/docs/Asset",
        headers: { authorization: `Bearer ${adminToken}` },
        payload: { title: "Shared Asset No Site", companyId },
      });

      // Admin sees all 3
      const adminList = await app.inject({
        method: "GET",
        url: "/api/v1/docs/Asset",
        headers: { authorization: `Bearer ${adminToken}` },
      });
      expect(adminList.json<{ ok: true; data: Array<{ title: string }> }>().data).toHaveLength(3);

      // Staff restricted to Site A (applyToEmpty=true) sees Site A + NULL, NEVER Site B
      const staffList = await app.inject({
        method: "GET",
        url: "/api/v1/docs/Asset",
        headers: { authorization: `Bearer ${staffToken}` },
      });
      const staffTitles = staffList
        .json<{ ok: true; data: Array<{ title: string }> }>()
        .data.map((d) => d.title)
        .sort();
      expect(staffTitles).toEqual(["Laptop Site A", "Shared Asset No Site"]);
    } finally {
      await app.close();
    }
  });
});
