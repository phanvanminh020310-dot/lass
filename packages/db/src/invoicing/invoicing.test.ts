import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DOCSTATUS, MoneyDecimal } from "@lass/core";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import {
  cancelInvoice,
  companies,
  convertUomQty,
  createDb,
  createInvoice,
  customers,
  getGeneralLedgerReport,
  getTrialBalanceReport,
  inTenantTransaction,
  invoices,
  itemPrices,
  items,
  lookupItemPrice,
  migrateDatabase,
  priceLists,
  seedStandardCoa,
  submitInvoice,
  suppliers,
  tenants,
  uomConversions,
  uoms,
} from "../index.js";

describe("Invoicing, Catalog, UoM, Price List, T-TAX-1 GL & Credit Note (M4-T02..M4-T07)", () => {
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

  it("posts T-TAX-1 Sales Invoice GL (289.83), handles Credit Note return reducing outstanding, Purchase Invoice, UoM & Price List", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const companyId = randomUUID();
    const actorId = randomUUID();
    const customerId = randomUUID();
    const supplierId = randomUUID();

    const { coa, itemId, priceListId } = await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "inv-t1", name: "Invoice T1" });
      await tx.insert(companies).values({
        id: companyId,
        tenantId,
        code: "LVN",
        name: "Lass VN",
        abbr: "LVN",
      });
      const coaMap = await seedStandardCoa(tx, tenantId, companyId);

      await tx.insert(uoms).values([
        { tenantId, code: "PCS", name: "Cái" },
        { tenantId, code: "BOX", name: "Thùng" },
      ]);
      await tx.insert(uomConversions).values({
        tenantId,
        fromUom: "BOX",
        toUom: "PCS",
        factor: "12.000000",
      });

      const [item] = await tx
        .insert(items)
        .values({ tenantId, itemCode: "SKU-001", itemName: "Sản phẩm 1", stockUom: "PCS" })
        .returning();
      const [pl] = await tx
        .insert(priceLists)
        .values({ tenantId, name: "Bảng giá bán lẻ", currency: "VND", isSelling: true })
        .returning();
      if (!item || !pl) throw new Error("Expected item & price list");

      await tx.insert(itemPrices).values({
        tenantId,
        priceListId: pl.id,
        itemId: item.id,
        rate: "100.0000",
        validFrom: "2026-01-01",
        validTo: "2026-12-31",
      });

      await tx.insert(customers).values({
        id: customerId,
        tenantId,
        code: "CUST-01",
        name: "Công ty Khách hàng A",
      });
      await tx.insert(suppliers).values({
        id: supplierId,
        tenantId,
        code: "SUP-01",
        name: "Nhà cung cấp B",
      });

      return { coa: coaMap, itemId: item.id, priceListId: pl.id };
    });

    // Verify M4-T03 UoM conversion & effective-date Item Price lookup
    await inTenantTransaction(db, tenantId, async (tx) => {
      expect(await convertUomQty(tx, { qty: "2", fromUom: "BOX", toUom: "PCS" })).toBe("24.0000");
      expect(await lookupItemPrice(tx, { priceListId, itemId, effectiveDate: "2026-06-15" })).toBe(
        "100.0000",
      );
    });

    const taxAcc = coa["3331"];
    if (!taxAcc) throw new Error("Missing tax account 3331");

    // M4-T05: Create & Submit Sales Invoice following T-TAX-1 (289.83)
    const sinv = await inTenantTransaction(db, tenantId, async (tx) => {
      const created = await createInvoice(tx, {
        tenantId,
        companyId,
        invoiceType: "SALES",
        ownerId: actorId,
        partyId: customerId,
        partyName: "Công ty Khách hàng A",
        postingDate: "2026-06-15",
        dueDate: "2026-07-15",
        items: [
          { itemId, itemCode: "SKU-001", qty: "2", rate: "100.00" },
          { itemId, itemCode: "SKU-001", qty: "1", rate: "50.50" },
        ],
        taxes: [
          { idx: 1, accountId: taxAcc, chargeType: "ON_NET_TOTAL", rate: "10" },
          { idx: 2, accountId: taxAcc, chargeType: "ON_PREVIOUS_ROW_TOTAL", rate: "5", rowId: 1 },
          { idx: 3, accountId: taxAcc, chargeType: "ON_PREVIOUS_ROW_AMOUNT", rate: "2", rowId: 1 },
        ],
      });
      expect(created.netTotal).toBe("250.5000");
      expect(created.totalTaxes).toBe("39.3300");
      expect(created.grandTotal).toBe("289.8300");
      return submitInvoice(tx, { tenantId, invoiceId: created.id, actorId });
    });

    expect(sinv.docstatus).toBe(DOCSTATUS.SUBMITTED);

    await inTenantTransaction(db, tenantId, async (tx) => {
      const gl = await getGeneralLedgerReport(tx, { companyId });
      const arRow = gl.find((r) => r.accountCode === "131");
      const revRow = gl.find((r) => r.accountCode === "511");
      const taxSum = gl
        .filter((r) => r.accountCode === "3331")
        .reduce((acc, r) => acc.plus(r.credit), new MoneyDecimal(0));

      expect(arRow?.debit).toBe("289.8300");
      expect(revRow?.credit).toBe("250.5000");
      expect(taxSum.toFixed(4)).toBe("39.3300");

      const tb = await getTrialBalanceReport(tx, { companyId });
      expect(tb.isBalanced).toBe(true);
    });

    // M4-T07: Credit Note (Return) for 100.00 reduces original invoice outstanding to 189.83
    await inTenantTransaction(db, tenantId, async (tx) => {
      const cn = await createInvoice(tx, {
        tenantId,
        companyId,
        invoiceType: "SALES",
        ownerId: actorId,
        partyId: customerId,
        partyName: "Công ty Khách hàng A",
        postingDate: "2026-06-20",
        dueDate: "2026-06-20",
        isReturn: true,
        returnAgainstId: sinv.id,
        items: [{ itemId, itemCode: "SKU-001", qty: "1", rate: "100.00" }],
        taxes: [],
      });
      await submitInvoice(tx, { tenantId, invoiceId: cn.id, actorId });

      const [refreshed] = await tx.select().from(invoices).where(eq(invoices.id, sinv.id));
      expect(refreshed?.outstandingAmount).toBe("189.8300");
    });

    // M4-T06: Purchase Invoice submit & cancel
    await inTenantTransaction(db, tenantId, async (tx) => {
      const pinv = await createInvoice(tx, {
        tenantId,
        companyId,
        invoiceType: "PURCHASE",
        ownerId: actorId,
        partyId: supplierId,
        partyName: "Nhà cung cấp B",
        postingDate: "2026-06-22",
        dueDate: "2026-07-22",
        items: [{ itemId, itemCode: "SKU-001", qty: "5", rate: "100.00" }],
        taxes: [{ idx: 1, accountId: taxAcc, chargeType: "ON_NET_TOTAL", rate: "10" }],
      });
      await submitInvoice(tx, { tenantId, invoiceId: pinv.id, actorId });
      const cancelled = await cancelInvoice(tx, { tenantId, invoiceId: pinv.id, actorId });
      expect(cancelled.docstatus).toBe(DOCSTATUS.CANCELLED);

      const tb = await getTrialBalanceReport(tx, { companyId });
      expect(tb.isBalanced).toBe(true);
    });
  });
});
