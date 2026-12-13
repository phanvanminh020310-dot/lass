import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DomainError, MoneyDecimal } from "@lass/core";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import {
  billCommercialOrder,
  companies,
  convertCommercialOrder,
  createAndSubmitPayment,
  createCommercialOrder,
  createDb,
  customers,
  fulfillOrderStock,
  getGeneralLedgerReport,
  getInvoiceOutstanding,
  getStockBalanceReport,
  getTrialBalanceReport,
  inTenantTransaction,
  items,
  migrateDatabase,
  seedStandardCoa,
  tenants,
  warehouses,
} from "../index.js";

describe("M7 Full Buy-to-Sell Chain: RFQ->PO->PR->PI, QTN->SO->DN->SI->Pay, Credit Limit, GL/TB/Stock Reconciliation", () => {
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

  it("executes full end-to-end scenario matching hand-calculated COGS (600), Gross Profit (480), Stock (4@400), AR (0), TB balanced", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const companyId = randomUUID();
    const actorId = randomUUID();
    const supplierId = randomUUID();
    const customerId = randomUUID();

    const { coa, whId, itemId } = await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "m7-e2e", name: "M7 E2E" });
      await tx.insert(companies).values({
        id: companyId,
        tenantId,
        code: "LVN",
        name: "Lass VN",
        abbr: "LVN",
      });
      const coaMap = await seedStandardCoa(tx, tenantId, companyId);
      const [wh] = await tx
        .insert(warehouses)
        .values({ tenantId, companyId, code: "WH-1", name: "Kho 1", path: "WH_1" })
        .returning();
      const [itm] = await tx
        .insert(items)
        .values({
          tenantId,
          itemCode: "SKU-E2E",
          itemName: "Sản phẩm E2E",
          valuationMethod: "MOVING_AVERAGE",
        })
        .returning();
      await tx.insert(customers).values({
        id: customerId,
        tenantId,
        code: "C-LIMIT",
        name: "Khách hàng giới hạn tín dụng",
        creditLimit: "1500.0000",
      });
      if (!wh || !itm) throw new Error("Setup failed");
      return { coa: coaMap, whId: wh.id, itemId: itm.id };
    });

    // 1. RFQ -> Purchase Order (10 @ 100 = 1000) -> Purchase Receipt (10) -> Purchase Invoice (10)
    await inTenantTransaction(db, tenantId, async (tx) => {
      const rfq = await createCommercialOrder(tx, {
        tenantId,
        companyId,
        orderType: "RFQ",
        ownerId: actorId,
        partyId: supplierId,
        partyName: "NCC Thép",
        transactionDate: "2026-06-01",
        lines: [{ itemId, itemCode: "SKU-E2E", qty: "10", rate: "100.00" }],
      });
      const po = await convertCommercialOrder(tx, {
        tenantId,
        sourceOrderId: rfq.id,
        targetOrderType: "PURCHASE_ORDER",
        ownerId: actorId,
        transactionDate: "2026-06-01",
      });
      const pr = await fulfillOrderStock(tx, {
        tenantId,
        orderId: po.id,
        warehouseId: whId,
        postingDatetime: "2026-06-02T08:00:00Z",
      });
      expect(pr.order.perReceived).toBe("100.00");

      const pi = await billCommercialOrder(tx, {
        tenantId,
        orderId: po.id,
        actorId,
        postingDate: "2026-06-02",
        dueDate: "2026-07-02",
      });
      expect(pi.order.perBilled).toBe("100.00");
    });

    // 2. Credit limit check: SO for 2000 > creditLimit 1500 MUST be blocked (M7-T05)
    await expect(
      inTenantTransaction(db, tenantId, (tx) =>
        createCommercialOrder(tx, {
          tenantId,
          companyId,
          orderType: "SALES_ORDER",
          ownerId: actorId,
          partyId: customerId,
          partyName: "Khách hàng giới hạn tín dụng",
          transactionDate: "2026-06-03",
          lines: [{ itemId, itemCode: "SKU-E2E", qty: "10", rate: "200.00" }],
        }),
      ),
    ).rejects.toSatisfy((err: unknown) => err instanceof DomainError && err.code === "VALIDATION");

    // 3. Quotation -> SO (6 @ 180 = 1080) -> Partial DN (4 -> 66.67%) -> Remaining DN (2 -> 100%) -> SI (1080) -> Receive 1080
    await inTenantTransaction(db, tenantId, async (tx) => {
      const qtn = await createCommercialOrder(tx, {
        tenantId,
        companyId,
        orderType: "QUOTATION",
        ownerId: actorId,
        partyId: customerId,
        partyName: "Khách hàng giới hạn tín dụng",
        transactionDate: "2026-06-03",
        lines: [{ itemId, itemCode: "SKU-E2E", qty: "6", rate: "180.00" }],
      });
      const so = await convertCommercialOrder(tx, {
        tenantId,
        sourceOrderId: qtn.id,
        targetOrderType: "SALES_ORDER",
        ownerId: actorId,
        transactionDate: "2026-06-03",
      });

      const dn1 = await fulfillOrderStock(tx, {
        tenantId,
        orderId: so.id,
        warehouseId: whId,
        postingDatetime: "2026-06-04T08:00:00Z",
        qtyOverride: "4",
      });
      expect(dn1.order.perDelivered).toBe("66.67");

      const dn2 = await fulfillOrderStock(tx, {
        tenantId,
        orderId: so.id,
        warehouseId: whId,
        postingDatetime: "2026-06-05T08:00:00Z",
        qtyOverride: "2",
      });
      expect(dn2.order.perDelivered).toBe("100.00");

      const billed = await billCommercialOrder(tx, {
        tenantId,
        orderId: so.id,
        actorId,
        postingDate: "2026-06-05",
        dueDate: "2026-07-05",
      });
      expect(billed.order.perBilled).toBe("100.00");
      expect(billed.invoice.grandTotal).toBe("1080.0000");

      // Collect 1080
      await createAndSubmitPayment(tx, {
        tenantId,
        companyId,
        ownerId: actorId,
        paymentType: "RECEIVE",
        partyId: customerId,
        partyName: "Khách hàng giới hạn tín dụng",
        paidFromAccountId: coa["131"] ?? "",
        paidToAccountId: coa["112"] ?? "",
        postingDate: "2026-06-06",
        paidAmount: "1080.00",
      });

      // Verify exact hand-calculated numbers across Stock, AR, GL, Trial Balance!
      expect(await getInvoiceOutstanding(tx, billed.invoice.id)).toBe("0.0000");

      const stockBal = await getStockBalanceReport(tx, companyId);
      expect(stockBal[0]?.actualQty).toBe("4.0000");
      expect(stockBal[0]?.stockValue).toBe("400.0000");

      const gl = await getGeneralLedgerReport(tx, { companyId });
      const revenue = gl
        .filter((r) => r.accountCode === "511")
        .reduce((s, r) => s.plus(r.credit).minus(r.debit), new MoneyDecimal(0));
      const cogs = gl
        .filter((r) => r.accountCode === "632")
        .reduce((s, r) => s.plus(r.debit).minus(r.credit), new MoneyDecimal(0));
      const grossProfit = revenue.minus(cogs);

      expect(revenue.toFixed(2)).toBe("1080.00");
      expect(cogs.toFixed(2)).toBe("600.00");
      expect(grossProfit.toFixed(2)).toBe("480.00");

      const tb = await getTrialBalanceReport(tx, { companyId });
      expect(tb.isBalanced).toBe(true);
    });
  });
});
