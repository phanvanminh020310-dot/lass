import { MoneyDecimal, toDecimalString } from "../decimal.js";
import { DomainError } from "../errors.js";

export interface GlEntryInput {
  readonly accountId: string;
  readonly debit?: string;
  readonly credit?: string;
  readonly debitInAccountCurrency?: string;
  readonly creditInAccountCurrency?: string;
  readonly accountCurrency?: string;
  readonly partyType?: string | null;
  readonly partyId?: string | null;
  readonly costCenterId?: string | null;
  readonly dimensions?: Readonly<Record<string, string>>;
  readonly voucherLineId?: string | null;
  readonly against?: string | null;
  readonly remarks?: string | null;
}

export interface NormalizedGlEntry {
  readonly accountId: string;
  readonly debit: string;
  readonly credit: string;
  readonly debitInAccountCurrency: string;
  readonly creditInAccountCurrency: string;
  readonly accountCurrency: string;
  readonly partyType: string | null;
  readonly partyId: string | null;
  readonly costCenterId: string | null;
  readonly dimensions: Readonly<Record<string, string>>;
  readonly voucherLineId: string | null;
  readonly against: string | null;
  readonly remarks: string | null;
}

const MAX_ROUND_OFF = new MoneyDecimal("0.01");

export function prepareBalancedGlEntries(
  entries: readonly GlEntryInput[],
  options: {
    readonly roundOffAccountId?: string | null;
    readonly companyCurrency?: string;
  } = {},
): readonly NormalizedGlEntry[] {
  if (entries.length === 0) {
    throw new DomainError("VALIDATION", "Bút toán sổ cái phải có ít nhất 2 dòng cân đối.");
  }

  const companyCurrency = options.companyCurrency ?? "VND";
  const normalized: NormalizedGlEntry[] = [];
  let totalDebit = new MoneyDecimal(0);
  let totalCredit = new MoneyDecimal(0);

  for (const entry of entries) {
    const debit = new MoneyDecimal(entry.debit ?? "0");
    const credit = new MoneyDecimal(entry.credit ?? "0");

    if (debit.isNegative() || credit.isNegative()) {
      throw new DomainError("VALIDATION", "Số tiền Nợ/Có không được âm.");
    }
    if (debit.gt(0) && credit.gt(0)) {
      throw new DomainError("VALIDATION", "Mỗi dòng sổ cái chỉ được ghi Nợ hoặc Có, không cả hai.");
    }
    if (debit.eq(0) && credit.eq(0)) {
      continue;
    }

    const debitAcc =
      entry.debitInAccountCurrency !== undefined
        ? new MoneyDecimal(entry.debitInAccountCurrency)
        : debit;
    const creditAcc =
      entry.creditInAccountCurrency !== undefined
        ? new MoneyDecimal(entry.creditInAccountCurrency)
        : credit;

    totalDebit = totalDebit.plus(debit);
    totalCredit = totalCredit.plus(credit);

    normalized.push({
      accountId: entry.accountId,
      debit: toDecimalString(debit, 4),
      credit: toDecimalString(credit, 4),
      debitInAccountCurrency: toDecimalString(debitAcc, 4),
      creditInAccountCurrency: toDecimalString(creditAcc, 4),
      accountCurrency: entry.accountCurrency ?? companyCurrency,
      partyType: entry.partyType ?? null,
      partyId: entry.partyId ?? null,
      costCenterId: entry.costCenterId ?? null,
      dimensions: entry.dimensions ?? {},
      voucherLineId: entry.voucherLineId ?? null,
      against: entry.against ?? null,
      remarks: entry.remarks ?? null,
    });
  }

  if (normalized.length === 0) {
    throw new DomainError("VALIDATION", "Tổng giá trị bút toán phải lớn hơn 0.");
  }

  const diff = totalDebit.minus(totalCredit);
  const absDiff = diff.abs();

  if (absDiff.gt(0)) {
    if (absDiff.lte(MAX_ROUND_OFF) && options.roundOffAccountId) {
      const roundAmt = toDecimalString(absDiff, 4);
      normalized.push({
        accountId: options.roundOffAccountId,
        debit: diff.isNegative() ? roundAmt : "0.0000",
        credit: diff.isPositive() ? roundAmt : "0.0000",
        debitInAccountCurrency: diff.isNegative() ? roundAmt : "0.0000",
        creditInAccountCurrency: diff.isPositive() ? roundAmt : "0.0000",
        accountCurrency: companyCurrency,
        partyType: null,
        partyId: null,
        costCenterId: null,
        dimensions: {},
        voucherLineId: null,
        against: null,
        remarks: "Tự động làm tròn chênh lệch (Round Off)",
      });
    } else {
      throw new DomainError(
        "UNBALANCED",
        `Bút toán mất cân đối Nợ/Có: chênh lệch ${toDecimalString(absDiff, 4)} (Tổng Nợ = ${toDecimalString(totalDebit, 4)}, Tổng Có = ${toDecimalString(totalCredit, 4)}).`,
      );
    }
  }

  return normalized;
}
