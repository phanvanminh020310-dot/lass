import { and, asc, eq, gt, inArray, sql } from "drizzle-orm";
import { DomainError, MoneyDecimal, toDecimalString } from "@lass/core";
import type { LassTransaction } from "../client.js";
import { items } from "../schema/invoicing.js";
import {
  batches,
  bins,
  materialRequests,
  serialNumbers,
  stockLedgerEntry,
  stockLedgerRepost,
  warehouses,
} from "../schema/stock.js";

export async function issueBatchFefo(
  tx: LassTransaction,
  params: { readonly itemId: string; readonly warehouseId: string; readonly qty: string },
): Promise<
  ReadonlyArray<{ readonly batchId: string; readonly batchNo: string; readonly qty: string }>
> {
  const candidates = await tx
    .select()
    .from(batches)
    .where(
      and(
        eq(batches.itemId, params.itemId),
        eq(batches.warehouseId, params.warehouseId),
        gt(batches.qty, "0"),
      ),
    )
    .orderBy(sql`${batches.expiryDate} ASC NULLS LAST`, asc(batches.createdAt));

  let remaining = new MoneyDecimal(params.qty);
  const allocations: Array<{ batchId: string; batchNo: string; qty: string }> = [];

  for (const batch of candidates) {
    if (remaining.lte(0)) break;
    const avail = new MoneyDecimal(batch.qty);
    const take = MoneyDecimal.min(remaining, avail);
    const nextQty = toDecimalString(avail.minus(take), 4);
    await tx.update(batches).set({ qty: nextQty }).where(eq(batches.id, batch.id));
    allocations.push({ batchId: batch.id, batchNo: batch.batchNo, qty: toDecimalString(take, 4) });
    remaining = remaining.minus(take);
  }

  if (remaining.gt(0)) {
    throw new DomainError("INSUFFICIENT_STOCK", "Không đủ số lượng lô (Batch FEFO) để xuất kho.");
  }

  return allocations;
}

export async function issueSerialNumbers(
  tx: LassTransaction,
  params: {
    readonly itemId: string;
    readonly warehouseId: string;
    readonly serialNos: readonly string[];
  },
): Promise<void> {
  if (params.serialNos.length === 0) return;

  const updated = await tx
    .update(serialNumbers)
    .set({ status: "DELIVERED", warehouseId: null })
    .where(
      and(
        eq(serialNumbers.itemId, params.itemId),
        eq(serialNumbers.warehouseId, params.warehouseId),
        eq(serialNumbers.status, "IN_STOCK"),
        inArray(serialNumbers.serialNo, [...params.serialNos]),
      ),
    )
    .returning({ serialNo: serialNumbers.serialNo });

  if (updated.length !== params.serialNos.length) {
    throw new DomainError(
      "INSUFFICIENT_STOCK",
      "Một hoặc nhiều số Serial không tồn tại trong kho hoặc đã được xuất trước đó.",
    );
  }
}

export async function runAutoReorderCheck(
  tx: LassTransaction,
  params: { readonly tenantId: string; readonly companyId: string; readonly dateKey: string },
): Promise<number> {
  const lowBins = await tx
    .select({
      itemId: bins.itemId,
      warehouseId: bins.warehouseId,
      projectedQty: bins.projectedQty,
      reorderLevel: items.reorderLevel,
      reorderQty: items.reorderQty,
    })
    .from(bins)
    .innerJoin(items, eq(bins.itemId, items.id))
    .where(
      and(
        eq(bins.companyId, params.companyId),
        gt(items.reorderLevel, "0"),
        sql`${bins.projectedQty} < ${items.reorderLevel}`,
      ),
    );

  let created = 0;
  for (const row of lowBins) {
    const reqQty = new MoneyDecimal(row.reorderQty).gt(0)
      ? row.reorderQty
      : toDecimalString(new MoneyDecimal(row.reorderLevel).minus(row.projectedQty), 4);
    const reorderKey = `${params.dateKey}:${row.itemId}:${row.warehouseId}`;
    const inserted = await tx
      .insert(materialRequests)
      .values({
        tenantId: params.tenantId,
        companyId: params.companyId,
        itemId: row.itemId,
        warehouseId: row.warehouseId,
        requestedQty: reqQty,
        status: "open",
        reorderKey,
      })
      .onConflictDoNothing()
      .returning({ id: materialRequests.id });
    if (inserted.length > 0) created += 1;
  }
  return created;
}

export async function getStockBalanceReport(tx: LassTransaction, companyId: string) {
  return tx
    .select({
      itemId: bins.itemId,
      itemCode: items.itemCode,
      itemName: items.itemName,
      warehouseId: bins.warehouseId,
      warehouseCode: warehouses.code,
      warehouseName: warehouses.name,
      actualQty: bins.actualQty,
      valuationRate: bins.valuationRate,
      stockValue: bins.stockValue,
      projectedQty: bins.projectedQty,
    })
    .from(bins)
    .innerJoin(items, eq(bins.itemId, items.id))
    .innerJoin(warehouses, eq(bins.warehouseId, warehouses.id))
    .where(eq(bins.companyId, companyId))
    .orderBy(asc(items.itemCode), asc(warehouses.code));
}

export async function getStockLedgerReport(tx: LassTransaction, companyId: string) {
  return tx
    .select({
      id: stockLedgerEntry.id,
      postingDatetime: stockLedgerEntry.postingDatetime,
      itemCode: items.itemCode,
      itemName: items.itemName,
      warehouseCode: warehouses.code,
      actualQty: stockLedgerEntry.actualQty,
      incomingRate: stockLedgerEntry.incomingRate,
      valuationRate: sql<string>`COALESCE(${stockLedgerRepost.valuationRate}, ${stockLedgerEntry.valuationRate})::text`,
      qtyAfterTransaction: sql<string>`COALESCE(${stockLedgerRepost.qtyAfterTransaction}, ${stockLedgerEntry.qtyAfterTransaction})::text`,
      stockValue: sql<string>`COALESCE(${stockLedgerRepost.stockValue}, ${stockLedgerEntry.stockValue})::text`,
      voucherType: stockLedgerEntry.voucherType,
    })
    .from(stockLedgerEntry)
    .innerJoin(items, eq(stockLedgerEntry.itemId, items.id))
    .innerJoin(warehouses, eq(stockLedgerEntry.warehouseId, warehouses.id))
    .leftJoin(stockLedgerRepost, eq(stockLedgerEntry.id, stockLedgerRepost.sleId))
    .where(eq(stockLedgerEntry.companyId, companyId))
    .orderBy(asc(stockLedgerEntry.postingDatetime), asc(stockLedgerEntry.creationSeq))
    .limit(500);
}
