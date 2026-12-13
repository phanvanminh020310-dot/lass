import { and, asc, eq, sql } from "drizzle-orm";
import {
  calculateInvoiceTaxes,
  canTransition,
  DOCSTATUS,
  DomainError,
  MoneyDecimal,
  toDecimalString,
  type DocStatus,
  type GlEntryInput,
  type TaxRowInput,
} from "@lass/core";
import type { LassTransaction } from "../client.js";
import { postGL, reverseGL } from "../accounting/gl-service.js";
import { recordAuditLog } from "../kernel/audit.js";
import { allocateSeriesName } from "../kernel/naming.js";
import { companyDefaultAccounts } from "../schema/accounting.js";
import { invoiceItems, invoices, invoiceTaxes } from "../schema/invoicing.js";
import { paymentLedgerEntry } from "../schema/payments.js";

export interface CreateInvoiceLineInput {
  readonly itemId?: string | null;
  readonly itemCode: string;
  readonly description?: string;
  readonly qty: string;
  readonly rate: string;
  readonly discountPercent?: string;
}

export interface CreateInvoiceParams {
  readonly tenantId: string;
  readonly companyId: string;
  readonly invoiceType: "SALES" | "PURCHASE";
  readonly ownerId: string;
  readonly partyId: string;
  readonly partyName: string;
  readonly postingDate: string;
  readonly dueDate: string;
  readonly currency?: string;
  readonly exchangeRate?: string;
  readonly isReturn?: boolean;
  readonly returnAgainstId?: string | null;
  readonly additionalDiscountAmount?: string;
  readonly remarks?: string;
  readonly items: readonly CreateInvoiceLineInput[];
  readonly taxes: readonly TaxRowInput[];
  readonly precision?: number;
}

export async function createInvoice(
  tx: LassTransaction,
  params: CreateInvoiceParams,
): Promise<typeof invoices.$inferSelect> {
  const precision = params.precision ?? 2;
  const computed = calculateInvoiceTaxes({
    precision,
    additionalDiscountAmount: params.additionalDiscountAmount,
    items: params.items.map((it, idx) => ({
      id: `line-${idx + 1}`,
      qty: it.qty,
      rate: it.rate,
      discountPercent: it.discountPercent,
    })),
    taxes: params.taxes,
  });

  const prefix = params.invoiceType === "SALES" ? "SINV" : "PINV";
  const name = await allocateSeriesName(tx, params.tenantId, `${prefix}-{YYYY}-{#####}`, {
    date: new Date(`${params.postingDate}T00:00:00Z`),
  });

  const [inv] = await tx
    .insert(invoices)
    .values({
      tenantId: params.tenantId,
      companyId: params.companyId,
      invoiceType: params.invoiceType,
      name,
      docstatus: DOCSTATUS.DRAFT,
      ownerId: params.ownerId,
      partyId: params.partyId,
      partyName: params.partyName,
      postingDate: params.postingDate,
      dueDate: params.dueDate,
      currency: params.currency ?? "VND",
      exchangeRate: params.exchangeRate ?? "1",
      isReturn: params.isReturn ?? false,
      returnAgainstId: params.returnAgainstId ?? null,
      netTotal: computed.netTotal,
      totalTaxes: computed.totalTaxes,
      grandTotal: computed.grandTotal,
      outstandingAmount: params.isReturn ? "0" : computed.grandTotal,
      remarks: params.remarks ?? null,
    })
    .returning();
  if (!inv) throw new Error("Không thể tạo hóa đơn.");

  for (let i = 0; i < params.items.length; i++) {
    const src = params.items[i];
    const calc = computed.items[i];
    if (!src || !calc) continue;
    await tx.insert(invoiceItems).values({
      tenantId: params.tenantId,
      invoiceId: inv.id,
      idx: i + 1,
      itemId: src.itemId ?? null,
      itemCode: src.itemCode,
      description: src.description ?? "",
      qty: calc.qty,
      rate: calc.rate,
      amount: calc.amount,
      netAmount: calc.netAmount,
    });
  }

  for (const tax of computed.taxes) {
    const srcTax = params.taxes.find((t) => t.idx === tax.idx);
    await tx.insert(invoiceTaxes).values({
      tenantId: params.tenantId,
      invoiceId: inv.id,
      idx: tax.idx,
      accountId: tax.accountId,
      chargeType: tax.chargeType,
      rate: tax.rate,
      taxAmount: tax.taxAmount,
      cumulativeTotal: tax.cumulativeTotal,
      addDeduct: srcTax?.addDeduct ?? "ADD",
      includedInPrintRate: srcTax?.includedInPrintRate ?? false,
    });
  }

  return inv;
}

export async function submitInvoice(
  tx: LassTransaction,
  params: { readonly tenantId: string; readonly invoiceId: string; readonly actorId: string },
): Promise<typeof invoices.$inferSelect> {
  const [inv] = await tx.select().from(invoices).where(eq(invoices.id, params.invoiceId)).limit(1);
  if (!inv) throw new DomainError("NOT_FOUND", "Không tìm thấy hóa đơn.");

  const check = canTransition(inv.docstatus as DocStatus, "submit", true);
  if (!check.allowed || check.nextDocstatus === null) {
    throw new DomainError("DOCSTATUS_INVALID", check.reason ?? "Không thể ghi sổ hóa đơn.");
  }

  const [defaults] = await tx
    .select()
    .from(companyDefaultAccounts)
    .where(eq(companyDefaultAccounts.companyId, inv.companyId))
    .limit(1);
  if (!defaults) {
    throw new DomainError("VALIDATION", "Công ty chưa cấu hình tài khoản mặc định.");
  }

  const taxRows = await tx
    .select()
    .from(invoiceTaxes)
    .where(eq(invoiceTaxes.invoiceId, inv.id))
    .orderBy(asc(invoiceTaxes.idx));

  const isSales = inv.invoiceType === "SALES";
  const partyAccount = isSales ? defaults.receivableAccountId : defaults.payableAccountId;
  const pnlAccount = isSales ? defaults.incomeAccountId : defaults.expenseAccountId;
  if (!partyAccount || !pnlAccount) {
    throw new DomainError("VALIDATION", "Thiếu tài khoản công nợ hoặc doanh thu/chi phí mặc định.");
  }

  const glEntries: GlEntryInput[] = [];
  const flip = inv.isReturn;
  const partyIsDebit = isSales ? !flip : flip;

  const grandAbs = new MoneyDecimal(inv.grandTotal).abs();
  const netAbs = new MoneyDecimal(inv.netTotal).abs();

  if (grandAbs.gt(0)) {
    glEntries.push({
      accountId: partyAccount,
      partyType: isSales ? "Customer" : "Supplier",
      partyId: inv.partyId,
      debit: partyIsDebit ? toDecimalString(grandAbs, 4) : "0",
      credit: partyIsDebit ? "0" : toDecimalString(grandAbs, 4),
      remarks: inv.name,
    });
  }

  if (netAbs.gt(0)) {
    glEntries.push({
      accountId: pnlAccount,
      debit: partyIsDebit ? "0" : toDecimalString(netAbs, 4),
      credit: partyIsDebit ? toDecimalString(netAbs, 4) : "0",
      remarks: inv.name,
    });
  }

  for (const t of taxRows) {
    const taxDec = new MoneyDecimal(t.taxAmount);
    if (taxDec.eq(0)) continue;
    const taxAbs = taxDec.abs();
    const sameSideAsPnl = taxDec.gt(0);
    const isDebit = sameSideAsPnl ? !partyIsDebit : partyIsDebit;
    glEntries.push({
      accountId: t.accountId,
      debit: isDebit ? toDecimalString(taxAbs, 4) : "0",
      credit: isDebit ? "0" : toDecimalString(taxAbs, 4),
      remarks: `Thuế ${inv.name}`,
    });
  }

  const voucherType = isSales ? "Sales Invoice" : "Purchase Invoice";
  const fxRate = new MoneyDecimal(inv.exchangeRate);
  const grandBase = grandAbs.times(fxRate);
  const netBase = netAbs.times(fxRate);

  // Convert GL entries to company base currency when exchangeRate != 1
  const scaledGlEntries: GlEntryInput[] = glEntries.map((e) => {
    const dr = new MoneyDecimal(e.debit ?? "0").times(fxRate);
    const cr = new MoneyDecimal(e.credit ?? "0").times(fxRate);
    return {
      ...e,
      debit: toDecimalString(dr, 4),
      credit: toDecimalString(cr, 4),
      debitInAccountCurrency: e.debit ?? "0",
      creditInAccountCurrency: e.credit ?? "0",
      accountCurrency: inv.currency,
    };
  });

  if (grandBase.gt(0) && netBase.gte(0)) {
    await postGL(tx, {
      tenantId: params.tenantId,
      companyId: inv.companyId,
      postingDate: inv.postingDate,
      voucherType,
      voucherId: inv.id,
      entries: scaledGlEntries,
      companyCurrency: inv.currency,
    });
  }

  // Record append-only Payment Ledger Entry (M5-T01)
  await tx.insert(paymentLedgerEntry).values({
    tenantId: params.tenantId,
    companyId: inv.companyId,
    partyType: isSales ? "Customer" : "Supplier",
    partyId: inv.partyId,
    accountId: partyAccount,
    voucherType,
    voucherId: inv.id,
    againstVoucherType: voucherType,
    againstVoucherId: inv.isReturn && inv.returnAgainstId ? inv.returnAgainstId : inv.id,
    amount: inv.isReturn ? toDecimalString(grandAbs.neg(), 4) : toDecimalString(grandAbs, 4),
    currency: inv.currency,
    dueDate: inv.dueDate,
    postingDate: inv.postingDate,
  });

  if (inv.isReturn && inv.returnAgainstId) {
    await tx
      .update(invoices)
      .set({
        outstandingAmount: sql`GREATEST(0, ${invoices.outstandingAmount} - ${toDecimalString(grandAbs, 4)}::numeric(18,4))`,
      })
      .where(
        and(eq(invoices.id, inv.returnAgainstId), eq(invoices.docstatus, DOCSTATUS.SUBMITTED)),
      );
  }

  const [updated] = await tx
    .update(invoices)
    .set({
      docstatus: check.nextDocstatus,
      version: sql`${invoices.version} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(invoices.id, inv.id))
    .returning();
  if (!updated) throw new Error("Không thể cập nhật trạng thái hóa đơn.");

  await recordAuditLog(tx, {
    tenantId: params.tenantId,
    doctype: voucherType,
    documentId: inv.id,
    actorId: params.actorId,
    action: "submit",
    before: { docstatus: inv.docstatus },
    after: { docstatus: updated.docstatus, grandTotal: updated.grandTotal },
  });

  return updated;
}

export async function cancelInvoice(
  tx: LassTransaction,
  params: { readonly tenantId: string; readonly invoiceId: string; readonly actorId: string },
): Promise<typeof invoices.$inferSelect> {
  const [inv] = await tx.select().from(invoices).where(eq(invoices.id, params.invoiceId)).limit(1);
  if (!inv) throw new DomainError("NOT_FOUND", "Không tìm thấy hóa đơn.");

  const check = canTransition(inv.docstatus as DocStatus, "cancel", true);
  if (!check.allowed || check.nextDocstatus === null) {
    throw new DomainError("DOCSTATUS_INVALID", check.reason ?? "Không thể hủy hóa đơn.");
  }

  const voucherType = inv.invoiceType === "SALES" ? "Sales Invoice" : "Purchase Invoice";
  await reverseGL(tx, { tenantId: params.tenantId, voucherType, voucherId: inv.id });

  const pleRows = await tx
    .select()
    .from(paymentLedgerEntry)
    .where(
      and(
        eq(paymentLedgerEntry.voucherType, voucherType),
        eq(paymentLedgerEntry.voucherId, inv.id),
      ),
    );
  for (const ple of pleRows) {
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
  }

  const [updated] = await tx
    .update(invoices)
    .set({
      docstatus: check.nextDocstatus,
      outstandingAmount: "0",
      version: sql`${invoices.version} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(invoices.id, inv.id))
    .returning();
  if (!updated) throw new Error("Không thể hủy hóa đơn.");

  return updated;
}
