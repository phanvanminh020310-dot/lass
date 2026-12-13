import { and, asc, eq, sql } from "drizzle-orm";
import {
  assertWithinAllowance,
  computeProgressPercent,
  DOCSTATUS,
  DomainError,
  mapDocument,
  MoneyDecimal,
  roundHalfUp,
  toDecimalString,
  type OrderDocType,
} from "@lass/core";
import type { LassTransaction } from "../client.js";
import { createInvoice, submitInvoice } from "../invoicing/invoice-service.js";
import { createDocumentLink } from "../kernel/document-links.js";
import { allocateSeriesName } from "../kernel/naming.js";
import { customers, invoices } from "../schema/invoicing.js";
import { commercialOrderLines, commercialOrders } from "../schema/orders.js";
import { postStockDocument } from "../stock/stock-documents.js";

export type CommercialOrderType = "QUOTATION" | "SALES_ORDER" | "RFQ" | "PURCHASE_ORDER";

const PREFIX_BY_TYPE: Record<CommercialOrderType, string> = {
  QUOTATION: "QTN",
  SALES_ORDER: "SO",
  RFQ: "RFQ",
  PURCHASE_ORDER: "PO",
};

const DOCTYPE_BY_TYPE: Record<CommercialOrderType, OrderDocType> = {
  QUOTATION: "Quotation",
  SALES_ORDER: "Sales Order",
  RFQ: "RFQ",
  PURCHASE_ORDER: "Purchase Order",
};

export interface CreateOrderLineInput {
  readonly itemId?: string | null;
  readonly itemCode: string;
  readonly qty: string;
  readonly rate: string;
  readonly sourceLineId?: string | null;
}

export async function createCommercialOrder(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly companyId: string;
    readonly orderType: CommercialOrderType;
    readonly ownerId: string;
    readonly partyId: string;
    readonly partyName: string;
    readonly transactionDate: string;
    readonly currency?: string;
    readonly sourceOrderId?: string | null;
    readonly lines: readonly CreateOrderLineInput[];
    readonly enforceCreditLimit?: boolean;
  },
): Promise<typeof commercialOrders.$inferSelect> {
  if (params.lines.length === 0) {
    throw new DomainError("VALIDATION", "Đơn hàng phải có ít nhất 1 dòng sản phẩm.");
  }

  let grandTotal = new MoneyDecimal(0);
  const computedLines = params.lines.map((l) => {
    const amount = roundHalfUp(new MoneyDecimal(l.qty).times(l.rate), 4);
    grandTotal = grandTotal.plus(amount);
    return { ...l, amount: toDecimalString(amount, 4) };
  });

  // M7-T05: Check customer credit limit when creating Sales Order
  if (params.orderType === "SALES_ORDER" && params.enforceCreditLimit !== false) {
    const [cust] = await tx
      .select()
      .from(customers)
      .where(eq(customers.id, params.partyId))
      .limit(1);
    if (cust && new MoneyDecimal(cust.creditLimit).gt(0)) {
      const outRes = await tx
        .select({
          total: sql<string>`COALESCE(SUM(${invoices.outstandingAmount}), 0)::text`,
        })
        .from(invoices)
        .where(
          and(
            eq(invoices.partyId, params.partyId),
            eq(invoices.invoiceType, "SALES"),
            eq(invoices.docstatus, DOCSTATUS.SUBMITTED),
          ),
        );
      const currentExposure = new MoneyDecimal(outRes[0]?.total ?? "0");
      if (currentExposure.plus(grandTotal).gt(cust.creditLimit)) {
        throw new DomainError(
          "VALIDATION",
          `Vượt hạn mức tín dụng khách hàng (${cust.creditLimit}): công nợ hiện tại ${toDecimalString(currentExposure, 2)} + đơn mới ${toDecimalString(grandTotal, 2)}.`,
        );
      }
    }
  }

  const name = await allocateSeriesName(
    tx,
    params.tenantId,
    `${PREFIX_BY_TYPE[params.orderType]}-{YYYY}-{#####}`,
    { date: new Date(`${params.transactionDate}T00:00:00Z`) },
  );

  const [order] = await tx
    .insert(commercialOrders)
    .values({
      tenantId: params.tenantId,
      companyId: params.companyId,
      orderType: params.orderType,
      name,
      ownerId: params.ownerId,
      partyId: params.partyId,
      partyName: params.partyName,
      transactionDate: params.transactionDate,
      currency: params.currency ?? "VND",
      grandTotal: toDecimalString(grandTotal, 4),
      sourceOrderId: params.sourceOrderId ?? null,
    })
    .returning();
  if (!order) throw new Error("Không thể tạo đơn hàng.");

  for (let i = 0; i < computedLines.length; i++) {
    const l = computedLines[i];
    if (!l) continue;
    await tx.insert(commercialOrderLines).values({
      tenantId: params.tenantId,
      orderId: order.id,
      idx: i + 1,
      itemId: l.itemId ?? null,
      itemCode: l.itemCode,
      qty: toDecimalString(l.qty, 4),
      rate: toDecimalString(l.rate, 4),
      amount: l.amount,
      sourceLineId: l.sourceLineId ?? null,
    });
  }

  return order;
}

export async function convertCommercialOrder(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly sourceOrderId: string;
    readonly targetOrderType: "SALES_ORDER" | "PURCHASE_ORDER";
    readonly ownerId: string;
    readonly transactionDate: string;
  },
): Promise<typeof commercialOrders.$inferSelect> {
  const [src] = await tx
    .select()
    .from(commercialOrders)
    .where(eq(commercialOrders.id, params.sourceOrderId))
    .limit(1);
  if (!src) throw new DomainError("NOT_FOUND", "Không tìm thấy chứng từ nguồn.");

  const srcLines = await tx
    .select()
    .from(commercialOrderLines)
    .where(eq(commercialOrderLines.orderId, src.id))
    .orderBy(asc(commercialOrderLines.idx));

  const mapped = mapDocument(
    {
      id: src.id,
      doctype: DOCTYPE_BY_TYPE[src.orderType as CommercialOrderType],
      name: src.name,
      companyId: src.companyId,
      partyId: src.partyId,
      partyName: src.partyName,
      currency: src.currency,
      lines: srcLines.map((l) => ({
        id: l.id,
        itemId: l.itemId,
        itemCode: l.itemCode,
        qty: l.qty,
        processedQty: "0",
        rate: l.rate,
      })),
    },
    DOCTYPE_BY_TYPE[params.targetOrderType],
  );

  const created = await createCommercialOrder(tx, {
    tenantId: params.tenantId,
    companyId: mapped.companyId,
    orderType: params.targetOrderType,
    ownerId: params.ownerId,
    partyId: mapped.partyId,
    partyName: mapped.partyName,
    transactionDate: params.transactionDate,
    currency: mapped.currency,
    sourceOrderId: src.id,
    lines: mapped.lines.map((l) => ({
      itemId: l.itemId,
      itemCode: l.itemCode,
      qty: l.qty,
      rate: l.rate,
      sourceLineId: l.sourceLineId,
    })),
  });

  await createDocumentLink(tx, {
    tenantId: params.tenantId,
    fromDoctype: mapped.sourceDoctype,
    fromId: src.id,
    toDoctype: mapped.targetDoctype,
    toId: created.id,
    amount: created.grandTotal,
  });

  return created;
}

export async function fulfillOrderStock(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly orderId: string;
    readonly warehouseId: string;
    readonly postingDatetime: string;
    readonly qtyOverride?: string;
    readonly allowancePercent?: string;
  },
): Promise<{
  readonly order: typeof commercialOrders.$inferSelect;
  readonly stockEntryIds: readonly string[];
}> {
  const [order] = await tx
    .select()
    .from(commercialOrders)
    .where(eq(commercialOrders.id, params.orderId))
    .limit(1);
  if (!order) throw new DomainError("NOT_FOUND", "Không tìm thấy đơn hàng.");

  const isSales = order.orderType === "SALES_ORDER";
  const isPurchase = order.orderType === "PURCHASE_ORDER";
  if (!isSales && !isPurchase) {
    throw new DomainError("VALIDATION", "Chỉ Sales Order hoặc Purchase Order mới tạo phiếu kho.");
  }

  const lines = await tx
    .select()
    .from(commercialOrderLines)
    .where(eq(commercialOrderLines.orderId, order.id))
    .orderBy(asc(commercialOrderLines.idx));

  const stockEntryIds: string[] = [];

  for (const line of lines) {
    const processed = isSales ? line.deliveredQty : line.receivedQty;
    const remaining = new MoneyDecimal(line.qty).minus(processed);
    const incomingQty = params.qtyOverride ? new MoneyDecimal(params.qtyOverride) : remaining;
    if (incomingQty.lte(0)) continue;

    assertWithinAllowance({
      sourceQty: line.qty,
      alreadyProcessedQty: processed,
      incomingQty: incomingQty.toString(),
      allowancePercent: params.allowancePercent ?? "0",
    });

    if (!line.itemId) {
      throw new DomainError("VALIDATION", `Dòng ${line.itemCode} thiếu itemId để ghi sổ kho.`);
    }

    const res = await postStockDocument(tx, {
      tenantId: params.tenantId,
      companyId: order.companyId,
      entryType: isSales ? "DELIVERY_NOTE" : "PURCHASE_RECEIPT",
      postingDatetime: params.postingDatetime,
      itemId: line.itemId,
      sourceWarehouseId: isSales ? params.warehouseId : null,
      targetWarehouseId: isPurchase ? params.warehouseId : null,
      qty: toDecimalString(incomingQty, 4),
      incomingRate: isPurchase ? line.rate : undefined,
      remarks: `Từ ${order.name}`,
    });
    stockEntryIds.push(res.entry.id);

    const nextProcessed = toDecimalString(new MoneyDecimal(processed).plus(incomingQty), 4);
    await tx
      .update(commercialOrderLines)
      .set(isSales ? { deliveredQty: nextProcessed } : { receivedQty: nextProcessed })
      .where(eq(commercialOrderLines.id, line.id));

    await createDocumentLink(tx, {
      tenantId: params.tenantId,
      fromDoctype: isSales ? "Sales Order" : "Purchase Order",
      fromId: order.id,
      fromLineId: line.id,
      toDoctype: isSales ? "Delivery Note" : "Purchase Receipt",
      toId: res.entry.id,
      qty: toDecimalString(incomingQty, 4),
      amount: res.entry.totalValue,
    });
  }

  const refreshedLines = await tx
    .select()
    .from(commercialOrderLines)
    .where(eq(commercialOrderLines.orderId, order.id));
  const pct = computeProgressPercent(
    refreshedLines.map((l) => ({
      qty: l.qty,
      processedQty: isSales ? l.deliveredQty : l.receivedQty,
    })),
  );

  const [updated] = await tx
    .update(commercialOrders)
    .set(
      isSales
        ? { perDelivered: pct, updatedAt: new Date() }
        : { perReceived: pct, updatedAt: new Date() },
    )
    .where(eq(commercialOrders.id, order.id))
    .returning();
  if (!updated) throw new Error("Không thể cập nhật tiến độ đơn hàng.");

  return { order: updated, stockEntryIds };
}

export async function billCommercialOrder(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly orderId: string;
    readonly actorId: string;
    readonly postingDate: string;
    readonly dueDate: string;
    readonly qtyOverride?: string;
    readonly allowancePercent?: string;
  },
): Promise<{
  readonly order: typeof commercialOrders.$inferSelect;
  readonly invoice: typeof invoices.$inferSelect;
}> {
  const [order] = await tx
    .select()
    .from(commercialOrders)
    .where(eq(commercialOrders.id, params.orderId))
    .limit(1);
  if (!order) throw new DomainError("NOT_FOUND", "Không tìm thấy đơn hàng.");

  const isSales = order.orderType === "SALES_ORDER";
  const isPurchase = order.orderType === "PURCHASE_ORDER";
  if (!isSales && !isPurchase) {
    throw new DomainError("VALIDATION", "Chỉ Sales Order hoặc Purchase Order mới xuất hóa đơn.");
  }

  const lines = await tx
    .select()
    .from(commercialOrderLines)
    .where(eq(commercialOrderLines.orderId, order.id))
    .orderBy(asc(commercialOrderLines.idx));

  const invoiceLines = [];
  for (const line of lines) {
    const remaining = new MoneyDecimal(line.qty).minus(line.billedQty);
    const incoming = params.qtyOverride ? new MoneyDecimal(params.qtyOverride) : remaining;
    if (incoming.lte(0)) continue;

    assertWithinAllowance({
      sourceQty: line.qty,
      alreadyProcessedQty: line.billedQty,
      incomingQty: incoming.toString(),
      allowancePercent: params.allowancePercent ?? "0",
    });

    invoiceLines.push({
      lineId: line.id,
      itemId: line.itemId,
      itemCode: line.itemCode,
      qty: toDecimalString(incoming, 4),
      rate: line.rate,
    });
  }

  if (invoiceLines.length === 0) {
    throw new DomainError("VALIDATION", "Đơn hàng đã xuất đủ hóa đơn.");
  }

  const invDraft = await createInvoice(tx, {
    tenantId: params.tenantId,
    companyId: order.companyId,
    invoiceType: isSales ? "SALES" : "PURCHASE",
    ownerId: params.actorId,
    partyId: order.partyId,
    partyName: order.partyName,
    postingDate: params.postingDate,
    dueDate: params.dueDate,
    currency: order.currency,
    items: invoiceLines,
    taxes: [],
    remarks: `Từ ${order.name}`,
  });

  const submittedInv = await submitInvoice(tx, {
    tenantId: params.tenantId,
    invoiceId: invDraft.id,
    actorId: params.actorId,
  });

  for (const il of invoiceLines) {
    await tx
      .update(commercialOrderLines)
      .set({ billedQty: sql`${commercialOrderLines.billedQty} + ${il.qty}::numeric(18,4)` })
      .where(eq(commercialOrderLines.id, il.lineId));

    await createDocumentLink(tx, {
      tenantId: params.tenantId,
      fromDoctype: isSales ? "Sales Order" : "Purchase Order",
      fromId: order.id,
      fromLineId: il.lineId,
      toDoctype: isSales ? "Sales Invoice" : "Purchase Invoice",
      toId: submittedInv.id,
      qty: il.qty,
      amount: submittedInv.grandTotal,
    });
  }

  const refreshed = await tx
    .select()
    .from(commercialOrderLines)
    .where(eq(commercialOrderLines.orderId, order.id));
  const perBilled = computeProgressPercent(
    refreshed.map((l) => ({ qty: l.qty, processedQty: l.billedQty })),
  );

  const [updated] = await tx
    .update(commercialOrders)
    .set({ perBilled, updatedAt: new Date() })
    .where(eq(commercialOrders.id, order.id))
    .returning();
  if (!updated) throw new Error("Không thể cập nhật tiến độ xuất hóa đơn.");

  return { order: updated, invoice: submittedInv };
}
