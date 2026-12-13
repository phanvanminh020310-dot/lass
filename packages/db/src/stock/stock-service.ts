import { and, asc, desc, eq, sql } from "drizzle-orm";
import {
  DomainError,
  MoneyDecimal,
  replayStockTimeline,
  toDecimalString,
  type StockMovementInput,
  type ValuationMethod,
} from "@lass/core";
import type { LassTransaction } from "../client.js";
import { postGL } from "../accounting/gl-service.js";
import { enqueueOutboxEvent } from "../kernel/outbox.js";
import { companyDefaultAccounts, periodLocks } from "../schema/accounting.js";
import { items } from "../schema/invoicing.js";
import { stockLayers, stockLedgerEntry, stockLedgerRepost } from "../schema/stock.js";

export interface PostStockParams {
  readonly tenantId: string;
  readonly companyId: string;
  readonly itemId: string;
  readonly warehouseId: string;
  readonly postingDatetime: string;
  readonly actualQty: string;
  readonly incomingRate?: string;
  readonly voucherType: string;
  readonly voucherId: string;
  readonly batchId?: string | null;
  readonly serialIds?: readonly string[];
  readonly allowNegativeStock?: boolean;
}

export interface PostStockResult {
  readonly sleId: string;
  readonly valuationRate: string;
  readonly qtyAfterTransaction: string;
  readonly stockValue: string;
  readonly outgoingCost: string;
  readonly repostingAsync: boolean;
  readonly cogsAdjustmentTotal: string;
}

export async function postStock(
  tx: LassTransaction,
  params: PostStockParams,
): Promise<PostStockResult> {
  const lockKey = `${params.tenantId}:${params.itemId}:${params.warehouseId}`;
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`);

  const [item] = await tx.select().from(items).where(eq(items.id, params.itemId)).limit(1);
  if (!item) throw new DomainError("NOT_FOUND", "Không tìm thấy hàng hóa.");

  const method = (item.valuationMethod === "FIFO" ? "FIFO" : "MOVING_AVERAGE") as ValuationMethod;

  const existingRows = await tx
    .select({ sle: stockLedgerEntry, repostCost: stockLedgerRepost.outgoingCost })
    .from(stockLedgerEntry)
    .leftJoin(stockLedgerRepost, eq(stockLedgerEntry.id, stockLedgerRepost.sleId))
    .where(
      and(
        eq(stockLedgerEntry.itemId, params.itemId),
        eq(stockLedgerEntry.warehouseId, params.warehouseId),
      ),
    )
    .orderBy(asc(stockLedgerEntry.postingDatetime), asc(stockLedgerEntry.creationSeq));

  const newTimeMs = Date.parse(params.postingDatetime);
  const lastExisting = existingRows[existingRows.length - 1]?.sle;
  const isBackdated = lastExisting ? newTimeMs < lastExisting.postingDatetime.getTime() : false;

  const tempId = "00000000-0000-0000-0000-000000000000";
  const priorMovements: StockMovementInput[] = existingRows.map((r) => ({
    id: r.sle.id,
    postingDatetime: r.sle.postingDatetime.toISOString(),
    creationSeq: Number(r.sle.creationSeq),
    actualQty: r.sle.actualQty,
    incomingRate: r.sle.incomingRate,
  }));

  const maxSeq = priorMovements.reduce((m, r) => Math.max(m, r.creationSeq), 0);
  const candidateMovement: StockMovementInput = {
    id: tempId,
    postingDatetime: new Date(params.postingDatetime).toISOString(),
    creationSeq: maxSeq + 1,
    actualQty: params.actualQty,
    incomingRate: params.incomingRate ?? "0",
  };

  const timeline = replayStockTimeline([...priorMovements, candidateMovement], method, {
    allowNegativeStock: params.allowNegativeStock,
  });

  const computedNew = timeline.entries.find((e) => e.id === tempId);
  if (!computedNew) throw new Error("Không tính được định giá tồn kho.");

  const insertedRes = await tx.execute<{ id: string }>(sql`
    INSERT INTO stock_ledger_entry (
      tenant_id, company_id, item_id, warehouse_id, posting_datetime,
      actual_qty, incoming_rate, valuation_rate, qty_after_transaction,
      stock_value, stock_value_difference, voucher_type, voucher_id, batch_id, serial_ids
    ) VALUES (
      ${params.tenantId}::uuid, ${params.companyId}::uuid, ${params.itemId}::uuid, ${params.warehouseId}::uuid,
      ${new Date(params.postingDatetime).toISOString()}::timestamptz,
      ${computedNew.actualQty}::numeric(18,4), ${computedNew.incomingRate}::numeric(18,4),
      ${computedNew.valuationRate}::numeric(18,4), ${computedNew.qtyAfterTransaction}::numeric(18,4),
      ${computedNew.stockValue}::numeric(18,4), ${computedNew.stockValueDifference}::numeric(18,4),
      ${params.voucherType}, ${params.voucherId}::uuid,
      ${params.batchId ?? null}::uuid, ${JSON.stringify(params.serialIds ?? [])}::jsonb
    )
    RETURNING id
  `);
  const sleId = insertedRes.rows[0]?.id;
  if (!sleId) throw new Error("Không thể ghi bút toán kho (stock_ledger_entry).");

  await tx.insert(stockLedgerRepost).values({
    tenantId: params.tenantId,
    sleId,
    valuationRate: computedNew.valuationRate,
    qtyAfterTransaction: computedNew.qtyAfterTransaction,
    stockValue: computedNew.stockValue,
    outgoingCost: computedNew.outgoingCost,
  });

  let cogsAdjustmentTotal = new MoneyDecimal(0);
  let repostingAsync = false;

  if (isBackdated) {
    const affectedAfter = existingRows.filter((r) => r.sle.postingDatetime.getTime() > newTimeMs);

    if (affectedAfter.length > 500) {
      repostingAsync = true;
      await enqueueOutboxEvent(tx, {
        tenantId: params.tenantId,
        eventType: "stock.repost",
        aggregateType: params.voucherType,
        aggregateId: params.voucherId,
        payload: { itemId: params.itemId, warehouseId: params.warehouseId },
      });
    } else {
      const [defaults] = await tx
        .select()
        .from(companyDefaultAccounts)
        .where(eq(companyDefaultAccounts.companyId, params.companyId))
        .limit(1);
      const [lock] = await tx
        .select({ lockDate: periodLocks.lockDate })
        .from(periodLocks)
        .where(eq(periodLocks.companyId, params.companyId))
        .orderBy(desc(periodLocks.lockDate))
        .limit(1);

      for (const prior of affectedAfter) {
        const updated = timeline.entries.find((e) => e.id === prior.sle.id);
        if (!updated) continue;

        const prevCost = new MoneyDecimal(
          prior.repostCost ??
            (new MoneyDecimal(prior.sle.actualQty).lt(0)
              ? new MoneyDecimal(prior.sle.stockValueDifference).abs()
              : 0),
        );
        const newCost = new MoneyDecimal(updated.outgoingCost);
        const delta = newCost.minus(prevCost);

        await tx
          .insert(stockLedgerRepost)
          .values({
            tenantId: params.tenantId,
            sleId: prior.sle.id,
            valuationRate: updated.valuationRate,
            qtyAfterTransaction: updated.qtyAfterTransaction,
            stockValue: updated.stockValue,
            outgoingCost: updated.outgoingCost,
          })
          .onConflictDoUpdate({
            target: [stockLedgerRepost.tenantId, stockLedgerRepost.sleId],
            set: {
              valuationRate: updated.valuationRate,
              qtyAfterTransaction: updated.qtyAfterTransaction,
              stockValue: updated.stockValue,
              outgoingCost: updated.outgoingCost,
              updatedAt: new Date(),
            },
          });

        if (!delta.eq(0) && defaults?.cogsAccountId && defaults?.stockInHandAccountId) {
          cogsAdjustmentTotal = cogsAdjustmentTotal.plus(delta);
          const origDate = prior.sle.postingDatetime.toISOString().slice(0, 10);
          const adjDate =
            lock && origDate <= lock.lockDate ? new Date().toISOString().slice(0, 10) : origDate;
          const absDelta = toDecimalString(delta.abs(), 4);

          await postGL(tx, {
            tenantId: params.tenantId,
            companyId: params.companyId,
            postingDate: adjDate,
            voucherType: "Stock Repost",
            voucherId: prior.sle.voucherId,
            entries: [
              {
                accountId: defaults.cogsAccountId,
                debit: delta.gt(0) ? absDelta : "0",
                credit: delta.lt(0) ? absDelta : "0",
                remarks: "Điều chỉnh giá vốn do nhập lùi ngày (Backdated Repost)",
              },
              {
                accountId: defaults.stockInHandAccountId,
                debit: delta.lt(0) ? absDelta : "0",
                credit: delta.gt(0) ? absDelta : "0",
                remarks: "Điều chỉnh tồn kho do nhập lùi ngày (Backdated Repost)",
              },
            ],
          });
        }
      }
    }
  }

  await tx.execute(sql`
    INSERT INTO bins (tenant_id, company_id, item_id, warehouse_id, actual_qty, stock_value, valuation_rate, projected_qty)
    VALUES (
      ${params.tenantId}::uuid, ${params.companyId}::uuid, ${params.itemId}::uuid, ${params.warehouseId}::uuid,
      ${timeline.finalState.qty}::numeric(18,4), ${timeline.finalState.stockValue}::numeric(18,4),
      ${timeline.finalState.valuationRate}::numeric(18,4), ${timeline.finalState.qty}::numeric(18,4)
    )
    ON CONFLICT (tenant_id, item_id, warehouse_id)
    DO UPDATE SET
      actual_qty = EXCLUDED.actual_qty,
      stock_value = EXCLUDED.stock_value,
      valuation_rate = EXCLUDED.valuation_rate,
      projected_qty = EXCLUDED.actual_qty + bins.ordered_qty - bins.reserved_qty,
      updated_at = now()
  `);

  if (method === "FIFO") {
    await tx
      .delete(stockLayers)
      .where(
        and(eq(stockLayers.itemId, params.itemId), eq(stockLayers.warehouseId, params.warehouseId)),
      );
    for (const layer of timeline.finalState.fifoLayers) {
      await tx.insert(stockLayers).values({
        tenantId: params.tenantId,
        itemId: params.itemId,
        warehouseId: params.warehouseId,
        receiptLedgerId: layer.receiptId === tempId ? sleId : layer.receiptId,
        remainingQty: layer.remainingQty,
        rate: layer.rate,
      });
    }
  }

  return {
    sleId,
    valuationRate: computedNew.valuationRate,
    qtyAfterTransaction: computedNew.qtyAfterTransaction,
    stockValue: computedNew.stockValue,
    outgoingCost: computedNew.outgoingCost,
    repostingAsync,
    cogsAdjustmentTotal: toDecimalString(cogsAdjustmentTotal, 4),
  };
}
