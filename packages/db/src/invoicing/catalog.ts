import { and, desc, eq, gte, isNull, lte, or } from "drizzle-orm";
import { DomainError, MoneyDecimal, toDecimalString } from "@lass/core";
import type { LassTransaction } from "../client.js";
import { itemPrices, uomConversions } from "../schema/invoicing.js";

export async function convertUomQty(
  tx: LassTransaction,
  params: { readonly qty: string; readonly fromUom: string; readonly toUom: string },
): Promise<string> {
  if (params.fromUom === params.toUom) {
    return toDecimalString(params.qty, 4);
  }
  const [direct] = await tx
    .select()
    .from(uomConversions)
    .where(and(eq(uomConversions.fromUom, params.fromUom), eq(uomConversions.toUom, params.toUom)))
    .limit(1);
  if (direct) {
    return toDecimalString(new MoneyDecimal(params.qty).times(direct.factor), 4);
  }
  const [inverse] = await tx
    .select()
    .from(uomConversions)
    .where(and(eq(uomConversions.fromUom, params.toUom), eq(uomConversions.toUom, params.fromUom)))
    .limit(1);
  if (inverse) {
    return toDecimalString(new MoneyDecimal(params.qty).div(inverse.factor), 4);
  }
  throw new DomainError(
    "VALIDATION",
    `Không tìm thấy hệ số quy đổi đơn vị tính từ ${params.fromUom} sang ${params.toUom}.`,
  );
}

export async function lookupItemPrice(
  tx: LassTransaction,
  params: {
    readonly priceListId: string;
    readonly itemId: string;
    readonly effectiveDate: string;
  },
): Promise<string | null> {
  const [row] = await tx
    .select({ rate: itemPrices.rate })
    .from(itemPrices)
    .where(
      and(
        eq(itemPrices.priceListId, params.priceListId),
        eq(itemPrices.itemId, params.itemId),
        lte(itemPrices.validFrom, params.effectiveDate),
        or(isNull(itemPrices.validTo), gte(itemPrices.validTo, params.effectiveDate)),
      ),
    )
    .orderBy(desc(itemPrices.validFrom))
    .limit(1);

  return row?.rate ?? null;
}
