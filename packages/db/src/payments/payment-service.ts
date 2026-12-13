import { and, eq, gt, sql } from "drizzle-orm";
import {
  allocatePaymentAutomatically,
  calculateExchangeGainLoss,
  DOCSTATUS,
  DomainError,
  MoneyDecimal,
  toDecimalString,
  type GlEntryInput,
} from "@lass/core";
import type { LassTransaction } from "../client.js";
import { postGL } from "../accounting/gl-service.js";
import { allocateSeriesName } from "../kernel/naming.js";
import { companyDefaultAccounts } from "../schema/accounting.js";
import { invoices } from "../schema/invoicing.js";
import { paymentEntries, paymentLedgerEntry } from "../schema/payments.js";

export async function getInvoiceOutstanding(
  tx: LassTransaction,
  invoiceId: string,
): Promise<string> {
  const res = await tx
    .select({
      total: sql<string>`COALESCE(SUM(${paymentLedgerEntry.amount}), 0)::text`,
    })
    .from(paymentLedgerEntry)
    .where(eq(paymentLedgerEntry.againstVoucherId, invoiceId));
  return toDecimalString(res[0]?.total ?? "0", 4);
}

export interface SubmitPaymentParams {
  readonly tenantId: string;
  readonly companyId: string;
  readonly ownerId: string;
  readonly paymentType: "RECEIVE" | "PAY" | "TRANSFER";
  readonly partyId?: string | null;
  readonly partyName?: string;
  readonly paidFromAccountId: string;
  readonly paidToAccountId: string;
  readonly postingDate: string;
  readonly currency?: string;
  readonly exchangeRate?: string;
  readonly paidAmount: string;
  readonly autoAllocate?: boolean;
  readonly allocations?: ReadonlyArray<{ readonly invoiceId: string; readonly amount: string }>;
  readonly referenceNo?: string;
  readonly remarks?: string;
}

export async function createAndSubmitPayment(
  tx: LassTransaction,
  params: SubmitPaymentParams,
): Promise<{
  readonly payment: typeof paymentEntries.$inferSelect;
  readonly allocations: ReadonlyArray<{
    readonly invoiceId: string;
    readonly allocatedAmount: string;
  }>;
}> {
  const payDec = new MoneyDecimal(params.paidAmount);
  if (payDec.lte(0)) throw new DomainError("VALIDATION", "Số tiền thanh toán phải lớn hơn 0.");

  const name = await allocateSeriesName(tx, params.tenantId, "PE-{YYYY}-{#####}", {
    date: new Date(`${params.postingDate}T00:00:00Z`),
  });

  const partyType =
    params.paymentType === "RECEIVE"
      ? "Customer"
      : params.paymentType === "PAY"
        ? "Supplier"
        : null;
  const fxRate = new MoneyDecimal(params.exchangeRate ?? "1");

  const resolvedAllocs: Array<{
    invoiceId: string;
    invoiceType: string;
    invoiceExchangeRate: string;
    allocatedAmount: string;
    dueDate: string;
  }> = [];

  if (params.paymentType !== "TRANSFER" && params.partyId) {
    const invType = params.paymentType === "RECEIVE" ? "SALES" : "PURCHASE";
    const openInvoices = await tx
      .select()
      .from(invoices)
      .where(
        and(
          eq(invoices.companyId, params.companyId),
          eq(invoices.invoiceType, invType),
          eq(invoices.partyId, params.partyId),
          eq(invoices.docstatus, DOCSTATUS.SUBMITTED),
          gt(invoices.outstandingAmount, "0"),
        ),
      );

    if (params.allocations && params.allocations.length > 0) {
      for (const a of params.allocations) {
        const match = openInvoices.find((inv) => inv.id === a.invoiceId);
        if (!match)
          throw new DomainError("NOT_FOUND", `Không tìm thấy hóa đơn mở (${a.invoiceId}).`);
        resolvedAllocs.push({
          invoiceId: match.id,
          invoiceType: invType === "SALES" ? "Sales Invoice" : "Purchase Invoice",
          invoiceExchangeRate: match.exchangeRate,
          allocatedAmount: toDecimalString(a.amount, 4),
          dueDate: match.dueDate,
        });
      }
    } else if (params.autoAllocate !== false && openInvoices.length > 0) {
      const auto = allocatePaymentAutomatically(
        params.paidAmount,
        openInvoices.map((inv) => ({
          id: inv.id,
          name: inv.name,
          postingDate: inv.postingDate,
          dueDate: inv.dueDate,
          outstandingAmount: inv.outstandingAmount,
        })),
        4,
      );
      for (const line of auto.allocations) {
        const match = openInvoices.find((inv) => inv.id === line.invoiceId);
        if (!match) continue;
        resolvedAllocs.push({
          invoiceId: match.id,
          invoiceType: invType === "SALES" ? "Sales Invoice" : "Purchase Invoice",
          invoiceExchangeRate: match.exchangeRate,
          allocatedAmount: line.allocatedAmount,
          dueDate: match.dueDate,
        });
      }
    }
  }

  const totalAlloc = resolvedAllocs.reduce(
    (acc, a) => acc.plus(a.allocatedAmount),
    new MoneyDecimal(0),
  );
  if (totalAlloc.gt(payDec)) {
    throw new DomainError("VALIDATION", "Tổng số tiền phân bổ vượt quá số tiền thanh toán.");
  }
  const unallocated = payDec.minus(totalAlloc);

  const [pe] = await tx
    .insert(paymentEntries)
    .values({
      tenantId: params.tenantId,
      companyId: params.companyId,
      name,
      docstatus: DOCSTATUS.SUBMITTED,
      ownerId: params.ownerId,
      paymentType: params.paymentType,
      partyType,
      partyId: params.partyId ?? null,
      partyName: params.partyName ?? "",
      paidFromAccountId: params.paidFromAccountId,
      paidToAccountId: params.paidToAccountId,
      postingDate: params.postingDate,
      currency: params.currency ?? "VND",
      exchangeRate: toDecimalString(fxRate, 6),
      paidAmount: toDecimalString(payDec, 4),
      allocatedAmount: toDecimalString(totalAlloc, 4),
      unallocatedAmount: toDecimalString(unallocated, 4),
      referenceNo: params.referenceNo ?? null,
      remarks: params.remarks ?? null,
    })
    .returning();
  if (!pe) throw new Error("Không thể tạo chứng từ thanh toán.");

  // Compute exchange gain/loss across allocated foreign-currency invoices (M5-T05)
  let totalFxGainLoss = new MoneyDecimal(0);
  if (params.paymentType !== "TRANSFER") {
    for (const a of resolvedAllocs) {
      if (!new MoneyDecimal(a.invoiceExchangeRate).eq(fxRate)) {
        const fx = calculateExchangeGainLoss({
          allocatedForeignAmount: a.allocatedAmount,
          invoiceExchangeRate: a.invoiceExchangeRate,
          paymentExchangeRate: fxRate.toString(),
          paymentType: params.paymentType,
          precision: 4,
        });
        totalFxGainLoss = totalFxGainLoss.plus(fx.gainLossAmount);
      }
    }
  }

  const paidBase = payDec.times(fxRate);
  const glEntries: GlEntryInput[] = [];

  if (params.paymentType === "RECEIVE") {
    const arBase = paidBase.minus(totalFxGainLoss);
    glEntries.push({
      accountId: params.paidToAccountId,
      debit: toDecimalString(paidBase, 4),
      remarks: pe.name,
    });
    glEntries.push({
      accountId: params.paidFromAccountId,
      partyType: "Customer",
      partyId: params.partyId ?? null,
      credit: toDecimalString(arBase, 4),
      remarks: pe.name,
    });
  } else if (params.paymentType === "PAY") {
    const apBase = paidBase.plus(totalFxGainLoss);
    glEntries.push({
      accountId: params.paidToAccountId,
      partyType: "Supplier",
      partyId: params.partyId ?? null,
      debit: toDecimalString(apBase, 4),
      remarks: pe.name,
    });
    glEntries.push({
      accountId: params.paidFromAccountId,
      credit: toDecimalString(paidBase, 4),
      remarks: pe.name,
    });
  } else {
    glEntries.push({
      accountId: params.paidToAccountId,
      debit: toDecimalString(paidBase, 4),
      remarks: pe.name,
    });
    glEntries.push({
      accountId: params.paidFromAccountId,
      credit: toDecimalString(paidBase, 4),
      remarks: pe.name,
    });
  }

  if (!totalFxGainLoss.eq(0)) {
    const [defaults] = await tx
      .select({ fxAcc: companyDefaultAccounts.exchangeGainLossAccountId })
      .from(companyDefaultAccounts)
      .where(eq(companyDefaultAccounts.companyId, params.companyId))
      .limit(1);
    if (!defaults?.fxAcc) {
      throw new DomainError(
        "VALIDATION",
        "Chưa cấu hình tài khoản chênh lệch tỷ giá (Exchange Gain/Loss).",
      );
    }
    const fxAbs = totalFxGainLoss.abs();
    glEntries.push({
      accountId: defaults.fxAcc,
      debit: totalFxGainLoss.isNegative() ? toDecimalString(fxAbs, 4) : "0",
      credit: totalFxGainLoss.isPositive() ? toDecimalString(fxAbs, 4) : "0",
      remarks: `Chênh lệch tỷ giá ${pe.name}`,
    });
  }

  await postGL(tx, {
    tenantId: params.tenantId,
    companyId: params.companyId,
    postingDate: params.postingDate,
    voucherType: "Payment Entry",
    voucherId: pe.id,
    entries: glEntries,
    companyCurrency: params.currency ?? "VND",
  });

  // Record append-only Payment Ledger Entries & sync invoice outstanding projections
  if (partyType && params.partyId) {
    const partyAccount =
      params.paymentType === "RECEIVE" ? params.paidFromAccountId : params.paidToAccountId;

    for (const a of resolvedAllocs) {
      await tx.insert(paymentLedgerEntry).values({
        tenantId: params.tenantId,
        companyId: params.companyId,
        partyType,
        partyId: params.partyId,
        accountId: partyAccount,
        voucherType: "Payment Entry",
        voucherId: pe.id,
        againstVoucherType: a.invoiceType,
        againstVoucherId: a.invoiceId,
        amount: toDecimalString(new MoneyDecimal(a.allocatedAmount).neg(), 4),
        currency: params.currency ?? "VND",
        dueDate: a.dueDate,
        postingDate: params.postingDate,
      });

      const newOut = await getInvoiceOutstanding(tx, a.invoiceId);
      await tx
        .update(invoices)
        .set({ outstandingAmount: newOut, updatedAt: new Date() })
        .where(eq(invoices.id, a.invoiceId));
    }

    if (unallocated.gt(0)) {
      await tx.insert(paymentLedgerEntry).values({
        tenantId: params.tenantId,
        companyId: params.companyId,
        partyType,
        partyId: params.partyId,
        accountId: partyAccount,
        voucherType: "Payment Entry",
        voucherId: pe.id,
        againstVoucherType: "Payment Entry",
        againstVoucherId: pe.id,
        amount: toDecimalString(unallocated.neg(), 4),
        currency: params.currency ?? "VND",
        postingDate: params.postingDate,
      });
    }
  }

  return {
    payment: pe,
    allocations: resolvedAllocs.map((a) => ({
      invoiceId: a.invoiceId,
      allocatedAmount: a.allocatedAmount,
    })),
  };
}
