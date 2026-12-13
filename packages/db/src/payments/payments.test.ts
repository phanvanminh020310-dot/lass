import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import {
  cancelPaymentEntry,
  companies,
  createAndSubmitPayment,
  createDb,
  createInvoice,
  getAgingReport,
  getGeneralLedgerReport,
  getInvoiceOutstanding,
  getTrialBalanceReport,
  inTenantTransaction,
  migrateDatabase,
  paymentLedgerEntry,
  reconcileAdvancePayment,
  seedStandardCoa,
  submitInvoice,
  tenants,
  unreconcilePaymentAllocation,
} from "../index.js";

describe("Payments, PLE immutability, T-PAY-1, Advance/Unreconcile, FX Gain/Loss, Aging (M5-T01..M5-T07)", () => {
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

  it("T-PAY-1, cancel re-opens outstanding, advance reconcile/unreconcile, FX gain/loss, Aging, PLE immutable", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const companyId = randomUUID();
    const actorId = randomUUID();
    const customerId = randomUUID();

    const coa = await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "pay-t1", name: "Pay Tenant" });
      await tx.insert(companies).values({
        id: companyId,
        tenantId,
        code: "LVN",
        name: "Lass VN",
        abbr: "LVN",
      });
      return seedStandardCoa(tx, tenantId, companyId);
    });

    const arAcc = coa["131"];
    const bankAcc = coa["112"];
    if (!arAcc || !bankAcc) throw new Error("Missing AR/Bank accounts");

    // Create Invoice A = 100 (due 2026-06-05) and Invoice B = 200 (due 2026-06-10)
    const { invA, invB } = await inTenantTransaction(db, tenantId, async (tx) => {
      const a = await createInvoice(tx, {
        tenantId,
        companyId,
        invoiceType: "SALES",
        ownerId: actorId,
        partyId: customerId,
        partyName: "Khách hàng T-PAY-1",
        postingDate: "2026-06-01",
        dueDate: "2026-06-05",
        items: [{ itemCode: "SKU-A", qty: "1", rate: "100.00" }],
        taxes: [],
      });
      const b = await createInvoice(tx, {
        tenantId,
        companyId,
        invoiceType: "SALES",
        ownerId: actorId,
        partyId: customerId,
        partyName: "Khách hàng T-PAY-1",
        postingDate: "2026-06-01",
        dueDate: "2026-06-10",
        items: [{ itemCode: "SKU-B", qty: "2", rate: "100.00" }],
        taxes: [],
      });
      await submitInvoice(tx, { tenantId, invoiceId: a.id, actorId });
      await submitInvoice(tx, { tenantId, invoiceId: b.id, actorId });
      return { invA: a, invB: b };
    });

    // Pay 250 -> A = 0, B = 50 (T-PAY-1)
    const peRes = await inTenantTransaction(db, tenantId, (tx) =>
      createAndSubmitPayment(tx, {
        tenantId,
        companyId,
        ownerId: actorId,
        paymentType: "RECEIVE",
        partyId: customerId,
        partyName: "Khách hàng T-PAY-1",
        paidFromAccountId: arAcc,
        paidToAccountId: bankAcc,
        postingDate: "2026-06-12",
        paidAmount: "250.00",
      }),
    );

    await inTenantTransaction(db, tenantId, async (tx) => {
      expect(await getInvoiceOutstanding(tx, invA.id)).toBe("0.0000");
      expect(await getInvoiceOutstanding(tx, invB.id)).toBe("50.0000");

      // Aging as of 2026-06-20 -> 50.0000 in 0-30 bucket
      const aging = await getAgingReport(tx, {
        companyId,
        partyType: "Customer",
        asOfDate: "2026-06-20",
      });
      expect(aging.buckets["0-30"]).toBe("50.0000");
      expect(aging.totalOutstanding).toBe("50.0000");
    });

    // Unreconcile 20 from Invoice B -> B becomes 70, then reconcile 20 back -> B becomes 50
    await inTenantTransaction(db, tenantId, async (tx) => {
      await unreconcilePaymentAllocation(tx, {
        tenantId,
        paymentEntryId: peRes.payment.id,
        invoiceId: invB.id,
        amount: "20.00",
        postingDate: "2026-06-15",
      });
      expect(await getInvoiceOutstanding(tx, invB.id)).toBe("70.0000");

      await reconcileAdvancePayment(tx, {
        tenantId,
        paymentEntryId: peRes.payment.id,
        invoiceId: invB.id,
        amount: "20.00",
        postingDate: "2026-06-16",
      });
      expect(await getInvoiceOutstanding(tx, invB.id)).toBe("50.0000");
    });

    // Cancel payment -> re-opens A=100, B=200
    await inTenantTransaction(db, tenantId, async (tx) => {
      await cancelPaymentEntry(tx, { tenantId, paymentEntryId: peRes.payment.id });
      expect(await getInvoiceOutstanding(tx, invA.id)).toBe("100.0000");
      expect(await getInvoiceOutstanding(tx, invB.id)).toBe("200.0000");
    });

    // M5-T05: Multi-currency USD invoice (100 USD @ 25000) paid @ 25400 -> Exchange Gain 40,000 VND
    const fxCustomerId = randomUUID();
    await inTenantTransaction(db, tenantId, async (tx) => {
      const usdInv = await createInvoice(tx, {
        tenantId,
        companyId,
        invoiceType: "SALES",
        ownerId: actorId,
        partyId: fxCustomerId,
        partyName: "Global USD Corp",
        postingDate: "2026-06-01",
        dueDate: "2026-06-30",
        currency: "USD",
        exchangeRate: "25000",
        items: [{ itemCode: "SKU-USD", qty: "1", rate: "100.00" }],
        taxes: [],
      });
      await submitInvoice(tx, { tenantId, invoiceId: usdInv.id, actorId });

      const fxPay = await createAndSubmitPayment(tx, {
        tenantId,
        companyId,
        ownerId: actorId,
        paymentType: "RECEIVE",
        partyId: fxCustomerId,
        partyName: "Global USD Corp",
        paidFromAccountId: arAcc,
        paidToAccountId: bankAcc,
        postingDate: "2026-06-15",
        currency: "USD",
        exchangeRate: "25400",
        paidAmount: "100.00",
      });

      const gl = await getGeneralLedgerReport(tx, { companyId });
      const fxLine = gl.find((r) => r.voucherId === fxPay.payment.id && r.accountCode === "515");
      expect(fxLine?.credit).toBe("40000.0000");

      const tb = await getTrialBalanceReport(tx, { companyId });
      expect(tb.isBalanced).toBe(true);
    });

    // payment_ledger_entry immutability trigger blocks UPDATE/DELETE
    await expect(
      inTenantTransaction(db, tenantId, (tx) =>
        tx
          .update(paymentLedgerEntry)
          .set({ amount: "0" })
          .where(eq(paymentLedgerEntry.companyId, companyId)),
      ),
    ).rejects.toThrow(/append-only/i);
  });
});
