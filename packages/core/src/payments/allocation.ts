import { MoneyDecimal, roundHalfUp, toDecimalString } from "../decimal.js";
import { DomainError } from "../errors.js";

export interface OpenInvoiceForAllocation {
  readonly id: string;
  readonly name: string;
  readonly postingDate: string;
  readonly dueDate: string;
  readonly outstandingAmount: string;
}

export interface AllocationLine {
  readonly invoiceId: string;
  readonly invoiceName: string;
  readonly allocatedAmount: string;
  readonly remainingOutstanding: string;
}

export interface PaymentAllocationResult {
  readonly allocations: readonly AllocationLine[];
  readonly totalAllocated: string;
  readonly unallocatedAmount: string;
}

export function allocatePaymentAutomatically(
  paymentAmount: string,
  openInvoices: readonly OpenInvoiceForAllocation[],
  precision: number = 2,
): PaymentAllocationResult {
  const payDec = new MoneyDecimal(paymentAmount);
  if (payDec.lte(0)) {
    throw new DomainError("VALIDATION", "Số tiền thanh toán phải lớn hơn 0.");
  }

  const sorted = [...openInvoices]
    .filter((inv) => new MoneyDecimal(inv.outstandingAmount).gt(0))
    .sort((a, b) => {
      const byDue = a.dueDate.localeCompare(b.dueDate);
      if (byDue !== 0) return byDue;
      const byPost = a.postingDate.localeCompare(b.postingDate);
      if (byPost !== 0) return byPost;
      return a.id.localeCompare(b.id);
    });

  let remainingPayment = payDec;
  let totalAllocated = new MoneyDecimal(0);
  const allocations: AllocationLine[] = [];

  for (const inv of sorted) {
    if (remainingPayment.lte(0)) break;
    const outstanding = new MoneyDecimal(inv.outstandingAmount);
    const allocated = MoneyDecimal.min(remainingPayment, outstanding);
    const remainingInv = outstanding.minus(allocated);

    totalAllocated = totalAllocated.plus(allocated);
    remainingPayment = remainingPayment.minus(allocated);

    allocations.push({
      invoiceId: inv.id,
      invoiceName: inv.name,
      allocatedAmount: toDecimalString(allocated, precision),
      remainingOutstanding: toDecimalString(remainingInv, precision),
    });
  }

  return {
    allocations,
    totalAllocated: toDecimalString(totalAllocated, precision),
    unallocatedAmount: toDecimalString(remainingPayment, precision),
  };
}

export interface ExchangeGainLossResult {
  readonly invoiceBaseAmount: string;
  readonly paymentBaseAmount: string;
  readonly gainLossAmount: string; // >0 = Gain for RECEIVE (or Loss for PAY)
}

export function calculateExchangeGainLoss(params: {
  readonly allocatedForeignAmount: string;
  readonly invoiceExchangeRate: string;
  readonly paymentExchangeRate: string;
  readonly paymentType: "RECEIVE" | "PAY";
  readonly precision?: number;
}): ExchangeGainLossResult {
  const p = params.precision ?? 2;
  const foreign = new MoneyDecimal(params.allocatedForeignAmount);
  const invBase = roundHalfUp(foreign.times(params.invoiceExchangeRate), p);
  const payBase = roundHalfUp(foreign.times(params.paymentExchangeRate), p);

  // For RECEIVE: receiving more base currency than booked receivable = Gain (+)
  // For PAY: paying less base currency than booked payable = Gain (+)
  const gainLoss =
    params.paymentType === "RECEIVE" ? payBase.minus(invBase) : invBase.minus(payBase);

  return {
    invoiceBaseAmount: toDecimalString(invBase, p),
    paymentBaseAmount: toDecimalString(payBase, p),
    gainLossAmount: toDecimalString(gainLoss, p),
  };
}

export type AgingBucketKey = "0-30" | "31-60" | "61-90" | "90+";

export function classifyAgingBucket(dueDate: string, asOfDate: string): AgingBucketKey {
  const dueMs = Date.parse(`${dueDate}T00:00:00Z`);
  const asOfMs = Date.parse(`${asOfDate}T00:00:00Z`);
  const days = Math.max(0, Math.floor((asOfMs - dueMs) / 86_400_000));
  if (days <= 30) return "0-30";
  if (days <= 60) return "31-60";
  if (days <= 90) return "61-90";
  return "90+";
}
