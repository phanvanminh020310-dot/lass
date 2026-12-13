import { and, eq, sql } from "drizzle-orm";
import {
  classifyAgingBucket,
  DOCSTATUS,
  DomainError,
  MoneyDecimal,
  toDecimalString,
  type AgingBucketKey,
} from "@lass/core";
import type { LassTransaction } from "../client.js";
import { reverseGL } from "../accounting/gl-service.js";
import { invoices } from "../schema/invoicing.js";
import { paymentEntries, paymentLedgerEntry } from "../schema/payments.js";
import { getInvoiceOutstanding } from "./payment-service.js";

export async function cancelPaymentEntry(
  tx: LassTransaction,
  params: { readonly tenantId: string; readonly paymentEntryId: string },
): Promise<typeof paymentEntries.$inferSelect> {
  const [pe] = await tx
    .select()
    .from(paymentEntries)
    .where(eq(paymentEntries.id, params.paymentEntryId))
    .limit(1);
  if (!pe) throw new DomainError("NOT_FOUND", "Không tìm thấy chứng từ thanh toán.");
  if (pe.docstatus !== DOCSTATUS.SUBMITTED) {
    throw new DomainError("DOCSTATUS_INVALID", "Chỉ có thể hủy chứng từ thanh toán đã ghi sổ.");
  }

  await reverseGL(tx, {
    tenantId: params.tenantId,
    voucherType: "Payment Entry",
    voucherId: pe.id,
  });

  const ples = await tx
    .select()
    .from(paymentLedgerEntry)
    .where(
      and(
        eq(paymentLedgerEntry.voucherType, "Payment Entry"),
        eq(paymentLedgerEntry.voucherId, pe.id),
      ),
    );

  const affectedInvoices = new Set<string>();
  for (const ple of ples) {
    await tx.insert(paymentLedgerEntry).values({
      tenantId: params.tenantId,
      companyId: ple.companyId,
      partyType: ple.partyType,
      partyId: ple.partyId,
      accountId: ple.accountId,
      voucherType: ple.voucherType,
      voucherId: ple.voucherId,
      againstVoucherType: ple.againstVoucherType,
      againstVoucherId: ple.againstVoucherId,
      amount: toDecimalString(new MoneyDecimal(ple.amount).neg(), 4),
      currency: ple.currency,
      dueDate: ple.dueDate,
      postingDate: ple.postingDate,
      reversesEntryId: ple.id,
    });
    if (ple.againstVoucherType !== "Payment Entry") {
      affectedInvoices.add(ple.againstVoucherId);
    }
  }

  for (const invId of affectedInvoices) {
    const newOut = await getInvoiceOutstanding(tx, invId);
    await tx
      .update(invoices)
      .set({ outstandingAmount: newOut, updatedAt: new Date() })
      .where(eq(invoices.id, invId));
  }

  const [updated] = await tx
    .update(paymentEntries)
    .set({
      docstatus: DOCSTATUS.CANCELLED,
      allocatedAmount: "0",
      unallocatedAmount: "0",
      version: sql`${paymentEntries.version} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(paymentEntries.id, pe.id))
    .returning();
  if (!updated) throw new Error("Không thể hủy Payment Entry.");
  return updated;
}

export async function reconcileAdvancePayment(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly paymentEntryId: string;
    readonly invoiceId: string;
    readonly amount: string;
    readonly postingDate: string;
  },
): Promise<void> {
  const [pe] = await tx
    .select()
    .from(paymentEntries)
    .where(eq(paymentEntries.id, params.paymentEntryId))
    .limit(1);
  const [inv] = await tx.select().from(invoices).where(eq(invoices.id, params.invoiceId)).limit(1);
  if (!pe || !inv || !pe.partyType || !pe.partyId) {
    throw new DomainError("NOT_FOUND", "Không tìm thấy chứng từ thanh toán hoặc hóa đơn.");
  }

  const amt = new MoneyDecimal(params.amount);
  if (amt.lte(0) || amt.gt(pe.unallocatedAmount)) {
    throw new DomainError("VALIDATION", "Số tiền phân bổ vượt quá số dư tạm ứng chưa phân bổ.");
  }
  const currentInvOut = new MoneyDecimal(await getInvoiceOutstanding(tx, inv.id));
  if (amt.gt(currentInvOut)) {
    throw new DomainError("VALIDATION", "Số tiền phân bổ vượt quá công nợ còn lại của hóa đơn.");
  }

  const partyAccount = pe.paymentType === "RECEIVE" ? pe.paidFromAccountId : pe.paidToAccountId;
  const invType = inv.invoiceType === "SALES" ? "Sales Invoice" : "Purchase Invoice";

  await tx.insert(paymentLedgerEntry).values([
    {
      tenantId: params.tenantId,
      companyId: pe.companyId,
      partyType: pe.partyType,
      partyId: pe.partyId,
      accountId: partyAccount,
      voucherType: "Payment Entry",
      voucherId: pe.id,
      againstVoucherType: "Payment Entry",
      againstVoucherId: pe.id,
      amount: toDecimalString(amt, 4),
      currency: pe.currency,
      postingDate: params.postingDate,
    },
    {
      tenantId: params.tenantId,
      companyId: pe.companyId,
      partyType: pe.partyType,
      partyId: pe.partyId,
      accountId: partyAccount,
      voucherType: "Payment Entry",
      voucherId: pe.id,
      againstVoucherType: invType,
      againstVoucherId: inv.id,
      amount: toDecimalString(amt.neg(), 4),
      currency: pe.currency,
      dueDate: inv.dueDate,
      postingDate: params.postingDate,
    },
  ]);

  const newOut = await getInvoiceOutstanding(tx, inv.id);
  await tx.update(invoices).set({ outstandingAmount: newOut }).where(eq(invoices.id, inv.id));
  await tx
    .update(paymentEntries)
    .set({
      allocatedAmount: toDecimalString(new MoneyDecimal(pe.allocatedAmount).plus(amt), 4),
      unallocatedAmount: toDecimalString(new MoneyDecimal(pe.unallocatedAmount).minus(amt), 4),
    })
    .where(eq(paymentEntries.id, pe.id));
}

export async function unreconcilePaymentAllocation(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly paymentEntryId: string;
    readonly invoiceId: string;
    readonly amount: string;
    readonly postingDate: string;
  },
): Promise<void> {
  const [pe] = await tx
    .select()
    .from(paymentEntries)
    .where(eq(paymentEntries.id, params.paymentEntryId))
    .limit(1);
  const [inv] = await tx.select().from(invoices).where(eq(invoices.id, params.invoiceId)).limit(1);
  if (!pe || !inv || !pe.partyType || !pe.partyId) {
    throw new DomainError("NOT_FOUND", "Không tìm thấy chứng từ thanh toán hoặc hóa đơn.");
  }

  const amt = new MoneyDecimal(params.amount);
  const partyAccount = pe.paymentType === "RECEIVE" ? pe.paidFromAccountId : pe.paidToAccountId;
  const invType = inv.invoiceType === "SALES" ? "Sales Invoice" : "Purchase Invoice";

  await tx.insert(paymentLedgerEntry).values([
    {
      tenantId: params.tenantId,
      companyId: pe.companyId,
      partyType: pe.partyType,
      partyId: pe.partyId,
      accountId: partyAccount,
      voucherType: "Payment Entry",
      voucherId: pe.id,
      againstVoucherType: invType,
      againstVoucherId: inv.id,
      amount: toDecimalString(amt, 4),
      currency: pe.currency,
      dueDate: inv.dueDate,
      postingDate: params.postingDate,
    },
    {
      tenantId: params.tenantId,
      companyId: pe.companyId,
      partyType: pe.partyType,
      partyId: pe.partyId,
      accountId: partyAccount,
      voucherType: "Payment Entry",
      voucherId: pe.id,
      againstVoucherType: "Payment Entry",
      againstVoucherId: pe.id,
      amount: toDecimalString(amt.neg(), 4),
      currency: pe.currency,
      postingDate: params.postingDate,
    },
  ]);

  const newOut = await getInvoiceOutstanding(tx, inv.id);
  await tx.update(invoices).set({ outstandingAmount: newOut }).where(eq(invoices.id, inv.id));
  await tx
    .update(paymentEntries)
    .set({
      allocatedAmount: toDecimalString(new MoneyDecimal(pe.allocatedAmount).minus(amt), 4),
      unallocatedAmount: toDecimalString(new MoneyDecimal(pe.unallocatedAmount).plus(amt), 4),
    })
    .where(eq(paymentEntries.id, pe.id));
}

export interface AgingReportResult {
  readonly buckets: Record<AgingBucketKey, string>;
  readonly totalOutstanding: string;
  readonly invoices: ReadonlyArray<{
    readonly invoiceId: string;
    readonly invoiceName: string;
    readonly partyName: string;
    readonly dueDate: string;
    readonly outstanding: string;
    readonly bucket: AgingBucketKey;
  }>;
}

export async function getAgingReport(
  tx: LassTransaction,
  params: {
    readonly companyId: string;
    readonly partyType: "Customer" | "Supplier";
    readonly asOfDate: string;
  },
): Promise<AgingReportResult> {
  const invType = params.partyType === "Customer" ? "SALES" : "PURCHASE";
  const rows = await tx
    .select({
      invoiceId: invoices.id,
      invoiceName: invoices.name,
      partyName: invoices.partyName,
      dueDate: invoices.dueDate,
      outstanding: sql<string>`COALESCE(SUM(${paymentLedgerEntry.amount}), 0)::text`,
    })
    .from(invoices)
    .innerJoin(paymentLedgerEntry, eq(paymentLedgerEntry.againstVoucherId, invoices.id))
    .where(
      and(
        eq(invoices.companyId, params.companyId),
        eq(invoices.invoiceType, invType),
        eq(invoices.docstatus, DOCSTATUS.SUBMITTED),
      ),
    )
    .groupBy(invoices.id, invoices.name, invoices.partyName, invoices.dueDate);

  const sums: Record<AgingBucketKey, InstanceType<typeof MoneyDecimal>> = {
    "0-30": new MoneyDecimal(0),
    "31-60": new MoneyDecimal(0),
    "61-90": new MoneyDecimal(0),
    "90+": new MoneyDecimal(0),
  };

  let total = new MoneyDecimal(0);
  const openItems: Array<{
    invoiceId: string;
    invoiceName: string;
    partyName: string;
    dueDate: string;
    outstanding: string;
    bucket: AgingBucketKey;
  }> = [];

  for (const row of rows) {
    const outDec = new MoneyDecimal(row.outstanding);
    if (outDec.lte(0)) continue;
    const bucket = classifyAgingBucket(row.dueDate, params.asOfDate);
    sums[bucket] = sums[bucket].plus(outDec);
    total = total.plus(outDec);
    openItems.push({
      invoiceId: row.invoiceId,
      invoiceName: row.invoiceName,
      partyName: row.partyName,
      dueDate: row.dueDate,
      outstanding: toDecimalString(outDec, 4),
      bucket,
    });
  }

  return {
    buckets: {
      "0-30": toDecimalString(sums["0-30"], 4),
      "31-60": toDecimalString(sums["31-60"], 4),
      "61-90": toDecimalString(sums["61-90"], 4),
      "90+": toDecimalString(sums["90+"], 4),
    },
    totalOutstanding: toDecimalString(total, 4),
    invoices: openItems,
  };
}
