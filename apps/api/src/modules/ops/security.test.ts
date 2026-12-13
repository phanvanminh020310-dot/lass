import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  companies,
  createDb,
  documents,
  inTenantTransaction,
  migrateDatabase,
  sites,
  tenants,
  userPermissions,
} from "@lass/db";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import { buildApp } from "../../app.js";
import { signAuthToken } from "../../auth.js";
import {
  generateTotpCode,
  signWebhookPayload,
  SlidingWindowRateLimiter,
  verifyTotpCode,
  verifyWebhookSignature,
} from "./security.js";

const TEST_JWT_SECRET = "test-only-jwt-secret-minimum-32-chars!!";

describe("M10 Ops, Security, 2FA, Webhook HMAC, Global Search Permission Isolation & OWASP/RLS Audit", () => {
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

  it("M10-T08: verifies 100% of business tables have ENABLE + FORCE ROW LEVEL SECURITY", async () => {
    const res = await pg.pool.query<{
      relname: string;
      relrowsecurity: boolean;
      relforcerowsecurity: boolean;
    }>(`
      SELECT c.relname, c.relrowsecurity, c.relforcerowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relkind IN ('r', 'p')
        AND c.relispartition = false
        AND c.relname NOT IN ('_lass_migrations', 'outbox_processed')
      ORDER BY c.relname
    `);

    expect(res.rows.length).toBeGreaterThan(25);
    const missingRls = res.rows.filter((r) => !r.relrowsecurity || !r.relforcerowsecurity);
    expect(missingRls).toEqual([]);
  });

  it("M10-T01: verifies TOTP 2FA, Webhook HMAC-SHA256, and sliding-window rate limiter", () => {
    const secret = "48656c6c6f21deadbeef";
    const now = 1_780_000_000_000;
    const code = generateTotpCode(secret, now);
    expect(verifyTotpCode(secret, code, now)).toBe(true);
    expect(verifyTotpCode(secret, "000000", now)).toBe(false);

    const sig = signWebhookPayload('{"event":"invoice.submitted"}', "whsec_test_12345");
    expect(verifyWebhookSignature('{"event":"invoice.submitted"}', sig, "whsec_test_12345")).toBe(
      true,
    );
    expect(verifyWebhookSignature('{"event":"tampered"}', sig, "whsec_test_12345")).toBe(false);

    const rl = new SlidingWindowRateLimiter(2, 60_000);
    expect(rl.consume("k", now).allowed).toBe(true);
    expect(rl.consume("k", now).allowed).toBe(true);
    expect(rl.consume("k", now).allowed).toBe(false);
  });

  it("M10-T03, M10-T04, M10-T08: Global tsvector search honors User Permissions + RLS, Copilot is read-only, OWASP fuzzing never leaks 500 stack", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const companyId = randomUUID();
    const siteA = randomUUID();
    const siteB = randomUUID();
    const staffId = randomUUID();

    await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "m10-sec", name: "M10 Sec" });
      await tx.insert(companies).values({
        id: companyId,
        tenantId,
        code: "C1",
        name: "Công ty M10",
        abbr: "M10",
      });
      await tx.insert(sites).values([
        { id: siteA, tenantId, companyId, code: "SA", name: "Site A" },
        { id: siteB, tenantId, companyId, code: "SB", name: "Site B" },
      ]);
      await tx.insert(userPermissions).values({
        tenantId,
        userId: staffId,
        allowDoctype: "Site",
        allowedValue: siteA,
        applyToEmpty: false,
      });
      await tx.insert(documents).values([
        {
          tenantId,
          doctype: "Asset",
          name: "AST-SEARCH-A",
          ownerId: staffId,
          companyId,
          siteId: siteA,
          title: "Confidential Server Alpha",
        },
        {
          tenantId,
          doctype: "Asset",
          name: "AST-SEARCH-B",
          ownerId: staffId,
          companyId,
          siteId: siteB,
          title: "Confidential Server Beta",
        },
      ]);
    });

    const staffToken = await signAuthToken(
      { userId: staffId, tenantId, role: "Asset Manager", email: "staff@m10.local" },
      TEST_JWT_SECRET,
    );

    const app = await buildApp({ db, jwtSecret: TEST_JWT_SECRET });
    try {
      // Ready healthcheck
      const ready = await app.inject({ method: "GET", url: "/health/ready" });
      expect(ready.statusCode).toBe(200);

      // Global search for "Confidential" MUST NOT leak Site B document!
      const searchRes = await app.inject({
        method: "GET",
        url: "/api/v1/search?q=Confidential",
        headers: { authorization: `Bearer ${staffToken}` },
      });
      expect(searchRes.statusCode).toBe(200);
      const searchBody = searchRes.json<{ ok: true; data: Array<{ name: string }> }>();
      expect(searchBody.data.map((r) => r.name)).toEqual(["AST-SEARCH-A"]);

      // Copilot read-only endpoint
      const copilotRes = await app.inject({
        method: "POST",
        url: "/api/v1/copilot/assist",
        headers: { authorization: `Bearer ${staffToken}` },
        payload: { mode: "nl_to_filter", prompt: "hóa đơn đã ghi sổ" },
      });
      expect(copilotRes.statusCode).toBe(200);
      expect(copilotRes.json()).toMatchObject({
        ok: true,
        data: { readOnly: true, suggestion: { doctype: "Sales Invoice", docstatus: 1 } },
      });

      // OWASP Fuzz: SQL injection attempt in search query & forged JWT rejected cleanly
      const sqliRes = await app.inject({
        method: "GET",
        url: `/api/v1/search?q=${encodeURIComponent("' OR 1=1 --")}`,
        headers: { authorization: `Bearer ${staffToken}` },
      });
      expect(sqliRes.statusCode).toBe(200);
      expect(sqliRes.json<{ ok: true; data: unknown[] }>().data).toEqual([]);

      const forgedJwt = await app.inject({
        method: "GET",
        url: "/api/v1/me",
        headers: { authorization: "Bearer eyJhbGciOiJub25lIn0.eyJzdWIiOiJhIn0." },
      });
      expect(forgedJwt.statusCode).toBe(401);
      expect(forgedJwt.json()).toMatchObject({ ok: false, error: { code: "UNAUTHORIZED" } });
    } finally {
      await app.close();
    }
  });
});
