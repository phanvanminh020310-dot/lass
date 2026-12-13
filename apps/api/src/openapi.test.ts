import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb, migrateDatabase } from "@lass/db";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import { buildApp } from "./app.js";

const TEST_JWT_SECRET = "test-only-jwt-secret-minimum-32-chars!!";

describe("OpenAPI generation from Zod (M0-X1)", () => {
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

  it("serves valid OpenAPI 3.1 JSON generated from Zod route schemas at GET /openapi.json", async () => {
    const app = await buildApp({ db: createDb(pg.appPool), jwtSecret: TEST_JWT_SECRET });
    try {
      const res = await app.inject({ method: "GET", url: "/openapi.json" });
      expect(res.statusCode).toBe(200);
      const spec = res.json<{
        openapi: string;
        info: { title: string; version: string };
        paths: Record<string, unknown>;
      }>();
      expect(spec.openapi).toMatch(/^3\./);
      expect(spec.info.title).toBe("Lass ERP API");
      expect(spec.paths["/health"]).toBeDefined();
      expect(spec.paths["/api/v1/me"]).toBeDefined();
      expect(spec.paths["/api/v1/companies"]).toBeDefined();
    } finally {
      await app.close();
    }
  });
});
