import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import {
  companies,
  createDb,
  currencies,
  exchangeRates,
  fiscalYears,
  inTenantTransaction,
  migrateDatabase,
  tenants,
} from "../index.js";

describe("Fiscal Year non-overlap exclusion constraint, Currency & Exchange Rate (M3-T01)", () => {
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

  it("blocks overlapping fiscal years for the same company via GiST exclusion constraint, allows adjacent & other-company years", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const companyA = randomUUID();
    const companyB = randomUUID();

    await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "fy-t1", name: "FY Tenant" });
      await tx.insert(companies).values([
        { id: companyA, tenantId, code: "CA", name: "Công ty A", abbr: "CA" },
        { id: companyB, tenantId, code: "CB", name: "Công ty B", abbr: "CB" },
      ]);
      await tx.insert(currencies).values([
        { tenantId, code: "VND", name: "Đồng Việt Nam", symbol: "₫", precision: 0 },
        { tenantId, code: "USD", name: "US Dollar", symbol: "$", precision: 2 },
      ]);
      await tx.insert(exchangeRates).values({
        tenantId,
        fromCurrency: "USD",
        toCurrency: "VND",
        effectiveDate: "2026-01-01",
        rate: "25450.000000",
      });

      // FY 2026 for Company A
      await tx.insert(fiscalYears).values({
        tenantId,
        companyId: companyA,
        name: "FY2026",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
      });
      // Adjacent FY 2027 for Company A -> succeeds
      await tx.insert(fiscalYears).values({
        tenantId,
        companyId: companyA,
        name: "FY2027",
        startDate: "2027-01-01",
        endDate: "2027-12-31",
      });
      // Same FY 2026 for Company B -> succeeds
      await tx.insert(fiscalYears).values({
        tenantId,
        companyId: companyB,
        name: "FY2026",
        startDate: "2026-01-01",
        endDate: "2026-12-31",
      });
    });

    // Overlapping period on Company A MUST fail with exclusion violation (23P01)
    await expect(
      inTenantTransaction(db, tenantId, (tx) =>
        tx.insert(fiscalYears).values({
          tenantId,
          companyId: companyA,
          name: "FY2026-OVERLAP",
          startDate: "2026-06-01",
          endDate: "2027-05-31",
        }),
      ),
    ).rejects.toThrow(/fiscal_years_no_overlap|exclusion/i);
  });
});
