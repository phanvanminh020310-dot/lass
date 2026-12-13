import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { companies, createDb, inTenantTransaction, migrateDatabase, tenants } from "@lass/db";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import { buildApp } from "./app.js";
import { signAuthToken } from "./auth.js";
import { AppError, ERROR_CODES, type ErrorCode } from "./errors.js";

const TEST_JWT_SECRET = "test-only-jwt-secret-minimum-32-chars!!";

describe("Fastify API shell, envelope, errors, JWT tenant context (M0-T04)", () => {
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

  it("returns ok envelope on /health", async () => {
    const app = await buildApp({ db: createDb(pg.appPool), jwtSecret: TEST_JWT_SECRET });
    try {
      const res = await app.inject({ method: "GET", url: "/health" });
      expect(res.statusCode).toBe(200);
      const body = res.json<{ ok: boolean; data: { status: string } }>();
      expect(body.ok).toBe(true);
      expect(body.data.status).toBe("ok");
    } finally {
      await app.close();
    }
  });

  it("returns NOT_FOUND envelope on unknown routes and UNAUTHORIZED when missing JWT", async () => {
    const app = await buildApp({ db: createDb(pg.appPool), jwtSecret: TEST_JWT_SECRET });
    try {
      const notFound = await app.inject({ method: "GET", url: "/does-not-exist" });
      expect(notFound.statusCode).toBe(404);
      expect(notFound.json()).toEqual({
        ok: false,
        error: {
          code: "NOT_FOUND",
          message: expect.any(String),
        },
      });

      const unauth = await app.inject({ method: "GET", url: "/api/v1/me" });
      expect(unauth.statusCode).toBe(401);
      expect(unauth.json()).toEqual({
        ok: false,
        error: {
          code: "UNAUTHORIZED",
          message: expect.any(String),
        },
      });
    } finally {
      await app.close();
    }
  });

  it("maps every §3-A10 error code and ZodError with fields cleanly", async () => {
    const app = await buildApp({ db: createDb(pg.appPool), jwtSecret: TEST_JWT_SECRET });
    const schema = z.object({ amount: z.string().min(1) });

    app.get("/_test/zod", () => {
      schema.parse({ amount: "" });
      return { ok: true };
    });

    app.get<{ Params: { code: ErrorCode } }>("/_test/err/:code", (req) => {
      throw new AppError(req.params.code, `Lỗi kiểm thử ${req.params.code}`);
    });

    try {
      const zodRes = await app.inject({ method: "GET", url: "/_test/zod" });
      expect(zodRes.statusCode).toBe(400);
      const zodBody = zodRes.json<{
        ok: false;
        error: { code: string; message: string; fields?: Record<string, string[]> };
      }>();
      expect(zodBody.ok).toBe(false);
      expect(zodBody.error.code).toBe("VALIDATION");
      expect(zodBody.error.fields?.amount).toBeDefined();

      for (const code of ERROR_CODES) {
        const res = await app.inject({ method: "GET", url: `/_test/err/${code}` });
        const body = res.json<{ ok: false; error: { code: string; message: string } }>();
        expect(body.ok).toBe(false);
        expect(body.error.code).toBe(code);
        expect(body.error.message.length).toBeGreaterThan(0);
      }
    } finally {
      await app.close();
    }
  });

  it("enforces tenant isolation on /api/v1/companies using JWT tenant_id", async () => {
    const db = createDb(pg.appPool);
    const tenantA = randomUUID();
    const tenantB = randomUUID();

    await inTenantTransaction(db, tenantA, async (tx) => {
      await tx.insert(tenants).values({ id: tenantA, slug: "api-ta", name: "API Tenant A" });
      await tx.insert(companies).values({
        id: randomUUID(),
        tenantId: tenantA,
        code: "API-A",
        name: "Công ty API A",
        abbr: "AA",
      });
    });

    await inTenantTransaction(db, tenantB, async (tx) => {
      await tx.insert(tenants).values({ id: tenantB, slug: "api-tb", name: "API Tenant B" });
      await tx.insert(companies).values({
        id: randomUUID(),
        tenantId: tenantB,
        code: "API-B",
        name: "Công ty API B",
        abbr: "AB",
      });
    });

    const app = await buildApp({ db, jwtSecret: TEST_JWT_SECRET });
    try {
      const tokenA = await signAuthToken(
        {
          userId: randomUUID(),
          tenantId: tenantA,
          role: "System Manager",
          email: "a@example.com",
        },
        TEST_JWT_SECRET,
      );

      const res = await app.inject({
        method: "GET",
        url: "/api/v1/companies",
        headers: { authorization: `Bearer ${tokenA}` },
      });

      expect(res.statusCode).toBe(200);
      const body = res.json<{ ok: true; data: Array<{ code: string }> }>();
      expect(body.ok).toBe(true);
      expect(body.data.map((c) => c.code)).toEqual(["API-A"]);
    } finally {
      await app.close();
    }
  });
});
