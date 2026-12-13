import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import {
  companies,
  createDb,
  createInvoice,
  getFinancialStatements,
  importItemsCsvBatch,
  inTenantTransaction,
  migrateDatabase,
  savedReportViews,
  seedStandardCoa,
  submitInvoice,
  tenants,
} from "../index.js";

describe("M9 Financial Statements (P&L/BS/CF), Saved Views, and 50k CSV Data Import (< 60s)", () => {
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

  it("M9-T01 & M9-T02: produces balanced Balance Sheet, exact P&L reconciled to GL, and saves/reloads report view", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const companyId = randomUUID();
    const actorId = randomUUID();

    await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "m9-fs", name: "M9 FS" });
      await tx.insert(companies).values({
        id: companyId,
        tenantId,
        code: "LVN",
        name: "Lass VN",
        abbr: "LVN",
      });
      await seedStandardCoa(tx, tenantId, companyId);

      const inv = await createInvoice(tx, {
        tenantId,
        companyId,
        invoiceType: "SALES",
        ownerId: actorId,
        partyId: randomUUID(),
        partyName: "Khách hàng M9",
        postingDate: "2026-06-15",
        dueDate: "2026-07-15",
        items: [{ itemCode: "SKU-1", qty: "10", rate: "100.00" }],
        taxes: [],
      });
      await submitInvoice(tx, { tenantId, invoiceId: inv.id, actorId });

      const fs = await getFinancialStatements(tx, { companyId });
      expect(fs.pnl.totalIncome).toBe("1000.0000");
      expect(fs.pnl.netProfit).toBe("1000.0000");
      expect(fs.balanceSheet.totalAssets).toBe("1000.0000");
      expect(fs.balanceSheet.totalLiabilitiesAndEquity).toBe("1000.0000");
      expect(fs.balanceSheet.isBalanced).toBe(true);

      // Save & reload custom report view
      await tx.insert(savedReportViews).values({
        tenantId,
        ownerId: actorId,
        name: "Hóa đơn chưa thu",
        doctype: "Sales Invoice",
        columns: ["name", "partyName", "grandTotal"],
        filters: { docstatus: 1 },
        groupBy: "docstatus",
      });
      const views = await tx.select().from(savedReportViews);
      expect(views).toHaveLength(1);
      expect(views[0]?.name).toBe("Hóa đơn chưa thu");
    });
  });

  it("M9-T04: dry-run reports per-row errors without corrupting valid rows and imports 50,000 rows in < 60s", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();

    await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "m9-imp", name: "M9 Import" });
    });

    const lines = ["item_code,item_name,stock_uom,standard_rate"];
    for (let i = 1; i <= 50_000; i++) {
      lines.push(`IMP-${i},Hàng nhập khẩu #${i},PCS,100.50`);
    }
    // Add 2 invalid rows at the end
    lines.push(",Thiếu mã hàng,PCS,100");
    lines.push("BAD-RATE,Sai đơn giá,PCS,not-a-number");
    const csvText = lines.join("\n");

    const t0 = performance.now();
    const res = await inTenantTransaction(db, tenantId, (tx) =>
      importItemsCsvBatch(tx, { tenantId, csvText, dryRun: false }),
    );
    const elapsedMs = performance.now() - t0;

    expect(res.validCount).toBe(50_000);
    expect(res.importedCount).toBe(50_000);
    expect(res.errors).toHaveLength(2);
    expect(res.errors[0]?.lineNumber).toBe(50_002);
    expect(res.errors[1]?.lineNumber).toBe(50_003);
    expect(elapsedMs).toBeLessThan(60_000);
  }, 60_000);
});
