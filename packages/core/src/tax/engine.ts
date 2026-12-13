import { MoneyDecimal, roundHalfUp, toDecimalString } from "../decimal.js";
import { DomainError } from "../errors.js";

export type TaxChargeType =
  "ON_NET_TOTAL" | "ON_PREVIOUS_ROW_AMOUNT" | "ON_PREVIOUS_ROW_TOTAL" | "ACTUAL";

export interface TaxItemInput {
  readonly id: string;
  readonly qty: string;
  readonly rate: string;
  readonly discountPercent?: string;
}

export interface TaxRowInput {
  readonly idx: number;
  readonly accountId: string;
  readonly chargeType: TaxChargeType;
  readonly rate?: string;
  readonly taxAmount?: string;
  readonly rowId?: number;
  readonly includedInPrintRate?: boolean;
  readonly addDeduct?: "ADD" | "DEDUCT";
  readonly description?: string;
}

export interface TaxCalculationInput {
  readonly items: readonly TaxItemInput[];
  readonly taxes: readonly TaxRowInput[];
  readonly additionalDiscountAmount?: string;
  readonly precision?: number;
}

export interface ComputedTaxItem {
  readonly id: string;
  readonly qty: string;
  readonly rate: string;
  readonly amount: string;
  readonly netAmount: string;
}

export interface ComputedTaxRow {
  readonly idx: number;
  readonly accountId: string;
  readonly chargeType: TaxChargeType;
  readonly rate: string;
  readonly taxAmount: string;
  readonly cumulativeTotal: string;
  readonly itemAllocations: Readonly<Record<string, string>>;
}

export interface TaxCalculationResult {
  readonly items: readonly ComputedTaxItem[];
  readonly taxes: readonly ComputedTaxRow[];
  readonly netTotal: string;
  readonly totalTaxes: string;
  readonly grandTotal: string;
  readonly roundedTotal: string;
}

function allocateProportionally(
  totalToAllocate: InstanceType<typeof MoneyDecimal>,
  items: ReadonlyArray<{ id: string; base: InstanceType<typeof MoneyDecimal> }>,
  precision: number,
): Record<string, string> {
  const result: Record<string, string> = {};
  if (items.length === 0) return result;

  const baseSum = items.reduce((acc, it) => acc.plus(it.base), new MoneyDecimal(0));
  let allocated = new MoneyDecimal(0);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    if (!item) continue;
    if (i === items.length - 1) {
      const remainder = roundHalfUp(totalToAllocate.minus(allocated), precision);
      result[item.id] = remainder.toFixed(precision);
    } else {
      const share = baseSum.eq(0)
        ? roundHalfUp(totalToAllocate.div(items.length), precision)
        : roundHalfUp(totalToAllocate.times(item.base).div(baseSum), precision);
      allocated = allocated.plus(share);
      result[item.id] = share.toFixed(precision);
    }
  }
  return result;
}

export function calculateInvoiceTaxes(input: TaxCalculationInput): TaxCalculationResult {
  const p = input.precision ?? 2;
  const sortedTaxes = [...input.taxes].sort((a, b) => a.idx - b.idx);

  // Step 1: Compute line amounts after line discount
  const rawItems = input.items.map((it) => {
    const qty = new MoneyDecimal(it.qty);
    const rate = new MoneyDecimal(it.rate);
    const gross = roundHalfUp(qty.times(rate), p);
    const discPct = new MoneyDecimal(it.discountPercent ?? "0");
    const discAmt = roundHalfUp(gross.times(discPct).div(100), p);
    const amount = gross.minus(discAmt);
    return { id: it.id, qty, rate, amount };
  });

  // Step 2: Allocate invoice-level additional discount proportionally
  const grossSum = rawItems.reduce((acc, it) => acc.plus(it.amount), new MoneyDecimal(0));
  const addDisc = roundHalfUp(new MoneyDecimal(input.additionalDiscountAmount ?? "0"), p);
  const discAlloc = addDisc.gt(0)
    ? allocateProportionally(
        addDisc,
        rawItems.map((it) => ({ id: it.id, base: it.amount })),
        p,
      )
    : {};

  // Step 3: Back-out inclusive taxes if any (supports single & multi-tier backward solve)
  const inclusiveRows = sortedTaxes.filter((t) => t.includedInPrintRate === true);
  let netDivisor = new MoneyDecimal(1);
  if (inclusiveRows.length > 0) {
    let rateSum = new MoneyDecimal(0);
    for (const row of inclusiveRows) {
      const r = new MoneyDecimal(row.rate ?? "0").div(100);
      const sign = row.addDeduct === "DEDUCT" ? -1 : 1;
      if (row.chargeType === "ON_NET_TOTAL") {
        rateSum = rateSum.plus(r.times(sign));
      } else if (row.chargeType === "ON_PREVIOUS_ROW_TOTAL") {
        netDivisor = netDivisor.times(new MoneyDecimal(1).plus(r.times(sign)));
      }
    }
    netDivisor = netDivisor.times(new MoneyDecimal(1).plus(rateSum));
  }

  const computedItems: Array<{
    id: string;
    qty: string;
    rate: string;
    amount: string;
    netDec: InstanceType<typeof MoneyDecimal>;
  }> = rawItems.map((it) => {
    const lineDisc = new MoneyDecimal(discAlloc[it.id] ?? "0");
    const afterDisc = it.amount.minus(lineDisc);
    const netDec = inclusiveRows.length > 0 ? roundHalfUp(afterDisc.div(netDivisor), p) : afterDisc;
    return {
      id: it.id,
      qty: it.qty.toString(),
      rate: toDecimalString(it.rate, p),
      amount: toDecimalString(afterDisc, p),
      netDec,
    };
  });

  const netTotal = computedItems.reduce((acc, it) => acc.plus(it.netDec), new MoneyDecimal(0));

  // Step 4: Evaluate tax rows in idx order
  const taxMap = new Map<
    number,
    { amount: InstanceType<typeof MoneyDecimal>; cumulative: InstanceType<typeof MoneyDecimal> }
  >();
  const computedTaxes: ComputedTaxRow[] = [];
  let runningTaxTotal = new MoneyDecimal(0);

  for (const row of sortedTaxes) {
    const sign = row.addDeduct === "DEDUCT" ? -1 : 1;
    const rateDec = new MoneyDecimal(row.rate ?? "0");
    let rawTax: InstanceType<typeof MoneyDecimal>;

    if (row.chargeType === "ON_NET_TOTAL") {
      if (row.includedInPrintRate && inclusiveRows.length === 1 && addDisc.eq(0)) {
        rawTax = grossSum.minus(netTotal);
      } else {
        rawTax = roundHalfUp(netTotal.times(rateDec).div(100), p);
      }
    } else if (row.chargeType === "ON_PREVIOUS_ROW_AMOUNT") {
      const ref = row.rowId !== undefined ? taxMap.get(row.rowId) : undefined;
      if (!ref) {
        throw new DomainError(
          "VALIDATION",
          `Dòng thuế #${row.idx} tham chiếu rowId không tồn tại.`,
        );
      }
      rawTax = roundHalfUp(ref.amount.abs().times(rateDec).div(100), p);
    } else if (row.chargeType === "ON_PREVIOUS_ROW_TOTAL") {
      const ref = row.rowId !== undefined ? taxMap.get(row.rowId) : undefined;
      if (!ref) {
        throw new DomainError(
          "VALIDATION",
          `Dòng thuế #${row.idx} tham chiếu rowId không tồn tại.`,
        );
      }
      rawTax = roundHalfUp(ref.cumulative.times(rateDec).div(100), p);
    } else {
      rawTax = roundHalfUp(new MoneyDecimal(row.taxAmount ?? "0"), p);
    }

    const signedTax = rawTax.times(sign);
    runningTaxTotal = runningTaxTotal.plus(signedTax);
    const cumulative = netTotal.plus(runningTaxTotal);
    taxMap.set(row.idx, { amount: signedTax, cumulative });

    const itemAllocations = allocateProportionally(
      signedTax,
      computedItems.map((it) => ({ id: it.id, base: it.netDec })),
      p,
    );

    computedTaxes.push({
      idx: row.idx,
      accountId: row.accountId,
      chargeType: row.chargeType,
      rate: toDecimalString(rateDec, p),
      taxAmount: toDecimalString(signedTax, p),
      cumulativeTotal: toDecimalString(cumulative, p),
      itemAllocations,
    });
  }

  const grandTotal = netTotal.plus(runningTaxTotal);

  return {
    items: computedItems.map((it) => ({
      id: it.id,
      qty: it.qty,
      rate: it.rate,
      amount: it.amount,
      netAmount: toDecimalString(it.netDec, p),
    })),
    taxes: computedTaxes,
    netTotal: toDecimalString(netTotal, p),
    totalTaxes: toDecimalString(runningTaxTotal, p),
    grandTotal: toDecimalString(grandTotal, p),
    roundedTotal: toDecimalString(roundHalfUp(grandTotal, p), p),
  };
}
