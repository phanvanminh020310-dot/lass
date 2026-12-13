import { MoneyDecimal, roundHalfUp } from "../decimal.js";

/**
 * [CẦN KẾ TOÁN XÁC NHẬN] — Cấu hình mẫu localization Việt Nam (TT200 / TT133, MST, hóa đơn điện tử).
 */
export interface VnTaxIdValidation {
  readonly valid: boolean;
  readonly normalized: string;
}

export function validateVnTaxId(mst: string): VnTaxIdValidation {
  const normalized = mst.replace(/\s+/g, "").trim();
  const valid = /^\d{10}(-\d{3})?$/.test(normalized);
  return { valid, normalized };
}

export function formatVnd(amount: string): string {
  const rounded = roundHalfUp(new MoneyDecimal(amount), 0).toFixed(0);
  const negative = rounded.startsWith("-");
  const digits = negative ? rounded.slice(1) : rounded;
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${negative ? "-" : ""}${grouped} ₫`;
}

export interface EInvoicePayload {
  readonly invoiceId: string;
  readonly invoiceNumber: string;
  readonly sellerTaxId: string;
  readonly buyerTaxId: string;
  readonly buyerName: string;
  readonly postingDate: string;
  readonly netTotal: string;
  readonly totalTaxes: string;
  readonly grandTotal: string;
}

export interface EInvoiceAdapter {
  readonly provider: string;
  issue(
    payload: EInvoicePayload,
  ): Promise<{ readonly externalId: string; readonly lookupCode: string }>;
}
