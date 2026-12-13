import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, inTenantTransaction, migrateDatabase, tenants } from "@lass/db";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import { buildApp } from "../app.js";
import { signAuthToken } from "../auth.js";

const TEST_JWT_SECRET = "test-only-jwt-secret-minimum-32-chars!!";

describe("Optimistic lock (If-Match/version) & Idempotency-Key (M1-T05, §3-A7,A8)", () => {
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

  it("replays identical POST response for same Idempotency-Key without creating duplicate rows", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const userId = randomUUID();

    await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "idem-t1", name: "Idem T1" });
    });

    const token = await signAuthToken(
      { userId, tenantId, role: "System Manager", email: "admin@idem.local" },
      TEST_JWT_SECRET,
    );

    const app = await buildApp({ db, jwtSecret: TEST_JWT_SECRET });
    try {
      const key = `create-${randomUUID()}`;
      const payload = { title: "Hóa đơn mẫu 1", data: { customer: "Acme" } };

      const first = await app.inject({
        method: "POST",
        url: "/api/v1/docs/Note",
        headers: {
          authorization: `Bearer ${token}`,
          "idempotency-key": key,
        },
        payload,
      });

      const second = await app.inject({
        method: "POST",
        url: "/api/v1/docs/Note",
        headers: {
          authorization: `Bearer ${token}`,
          "idempotency-key": key,
        },
        payload,
      });

      expect(first.statusCode).toBe(201);
      expect(second.statusCode).toBe(201);
      expect(second.json()).toEqual(first.json());

      const listRes = await app.inject({
        method: "GET",
        url: "/api/v1/docs/Note",
        headers: { authorization: `Bearer ${token}` },
      });
      const listBody = listRes.json<{ ok: true; data: Array<{ id: string }> }>();
      expect(listBody.data).toHaveLength(1);
    } finally {
      await app.close();
    }
  });

  it("handles 2 concurrent PATCH requests with same If-Match: 1 succeeds (200), 1 gets CONFLICT (409)", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const userId = randomUUID();

    await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "lock-t1", name: "Lock T1" });
    });

    const token = await signAuthToken(
      { userId, tenantId, role: "System Manager", email: "admin@lock.local" },
      TEST_JWT_SECRET,
    );

    const app = await buildApp({ db, jwtSecret: TEST_JWT_SECRET });
    try {
      const created = await app.inject({
        method: "POST",
        url: "/api/v1/docs/Note",
        headers: { authorization: `Bearer ${token}` },
        payload: { title: "Bản gốc", data: { note: "v1" } },
      });
      expect(created.statusCode).toBe(201);
      const doc = created.json<{ ok: true; data: { id: string; version: number } }>().data;
      expect(doc.version).toBe(1);

      const [r1, r2] = await Promise.all([
        app.inject({
          method: "PATCH",
          url: `/api/v1/docs/Note/${doc.id}`,
          headers: { authorization: `Bearer ${token}`, "if-match": "1" },
          payload: { title: "Cập nhật A" },
        }),
        app.inject({
          method: "PATCH",
          url: `/api/v1/docs/Note/${doc.id}`,
          headers: { authorization: `Bearer ${token}`, "if-match": "1" },
          payload: { title: "Cập nhật B" },
        }),
      ]);

      const statuses = [r1.statusCode, r2.statusCode].sort((a, b) => a - b);
      expect(statuses).toEqual([200, 409]);

      const conflictRes = r1.statusCode === 409 ? r1 : r2;
      expect(conflictRes.json()).toMatchObject({
        ok: false,
        error: { code: "CONFLICT" },
      });

      const okRes = r1.statusCode === 200 ? r1 : r2;
      expect(okRes.json<{ ok: true; data: { version: number } }>().data.version).toBe(2);
    } finally {
      await app.close();
    }
  });
});
