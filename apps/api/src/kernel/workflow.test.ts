import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, inTenantTransaction, migrateDatabase, tenants, workflowTasks } from "@lass/db";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import { buildApp } from "../app.js";
import { signAuthToken } from "../auth.js";

const TEST_JWT_SECRET = "test-only-jwt-secret-minimum-32-chars!!";

describe("Workflow Task Inbox API (M1-T13)", () => {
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

  it("returns open workflow tasks matching the user role isolated by tenant RLS", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const otherTenantId = randomUUID();
    const mgrId = randomUUID();

    await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "wf-t1", name: "WF T1" });
      await tx.insert(workflowTasks).values([
        {
          tenantId,
          doctype: "Purchase Order",
          documentId: randomUUID(),
          documentName: "PO-2026-00001",
          workflowState: "Chờ duyệt",
          assignedRole: "Purchase Manager",
          documentOwnerId: randomUUID(),
          status: "open",
        },
        {
          tenantId,
          doctype: "Purchase Order",
          documentId: randomUUID(),
          documentName: "PO-2026-00002",
          workflowState: "Đã duyệt",
          assignedRole: "Purchase Manager",
          documentOwnerId: randomUUID(),
          status: "completed",
        },
      ]);
    });

    await inTenantTransaction(db, otherTenantId, async (tx) => {
      await tx.insert(tenants).values({ id: otherTenantId, slug: "wf-t2", name: "WF T2" });
      await tx.insert(workflowTasks).values({
        tenantId: otherTenantId,
        doctype: "Purchase Order",
        documentId: randomUUID(),
        documentName: "PO-OTHER-00001",
        workflowState: "Chờ duyệt",
        assignedRole: "Purchase Manager",
        documentOwnerId: randomUUID(),
        status: "open",
      });
    });

    const mgrToken = await signAuthToken(
      { userId: mgrId, tenantId, role: "Purchase Manager", email: "mgr@wf.local" },
      TEST_JWT_SECRET,
    );

    const app = await buildApp({ db, jwtSecret: TEST_JWT_SECRET });
    try {
      const res = await app.inject({
        method: "GET",
        url: "/api/v1/inbox/tasks",
        headers: { authorization: `Bearer ${mgrToken}` },
      });
      expect(res.statusCode).toBe(200);
      const body = res.json<{ ok: true; data: Array<{ documentName: string }> }>();
      expect(body.data.map((t) => t.documentName)).toEqual(["PO-2026-00001"]);
    } finally {
      await app.close();
    }
  });
});
