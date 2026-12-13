import { and, eq } from "drizzle-orm";
import { DomainError, MoneyDecimal, toDecimalString } from "@lass/core";
import type { LassTransaction } from "../client.js";
import { postGL } from "../accounting/gl-service.js";
import { allocateSeriesName } from "../kernel/naming.js";
import { companyDefaultAccounts } from "../schema/accounting.js";
import { bins, stockEntries } from "../schema/stock.js";
import { postStock, type PostStockResult } from "./stock-service.js";

export async function postStockDocument(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly companyId: string;
    readonly entryType:
      "RECEIPT" | "ISSUE" | "TRANSFER" | "PURCHASE_RECEIPT" | "DELIVERY_NOTE" | "RECONCILIATION";
    readonly postingDatetime: string;
    readonly itemId: string;
    readonly sourceWarehouseId?: string | null;
    readonly targetWarehouseId?: string | null;
    readonly qty: string;
    readonly incomingRate?: string;
    readonly remarks?: string;
  },
): Promise<{
  readonly entry: typeof stockEntries.$inferSelect;
  readonly stockResult: PostStockResult;
}> {
  const prefixMap: Record<typeof params.entryType, string> = {
    RECEIPT: "STE",
    ISSUE: "STE",
    TRANSFER: "STE",
    PURCHASE_RECEIPT: "PREC",
    DELIVERY_NOTE: "DN",
    RECONCILIATION: "SREC",
  };
  const name = await allocateSeriesName(
    tx,
    params.tenantId,
    `${prefixMap[params.entryType]}-{YYYY}-{#####}`,
    { date: new Date(params.postingDatetime) },
  );

  const [doc] = await tx
    .insert(stockEntries)
    .values({
      tenantId: params.tenantId,
      companyId: params.companyId,
      name,
      entryType: params.entryType,
      postingDatetime: new Date(params.postingDatetime),
      remarks: params.remarks ?? null,
    })
    .returning();
  if (!doc) throw new Error("Không thể tạo chứng từ kho.");

  const [defaults] = await tx
    .select()
    .from(companyDefaultAccounts)
    .where(eq(companyDefaultAccounts.companyId, params.companyId))
    .limit(1);
  if (!defaults?.stockInHandAccountId || !defaults?.cogsAccountId || !defaults?.srbnbAccountId) {
    throw new DomainError("VALIDATION", "Chưa cấu hình tài khoản kho mặc định (156, 632, 3388).");
  }

  const postingDate = params.postingDatetime.slice(0, 10);

  if (params.entryType === "TRANSFER") {
    if (!params.sourceWarehouseId || !params.targetWarehouseId) {
      throw new DomainError("VALIDATION", "Chuyển kho yêu cầu cả kho xuất và kho nhập.");
    }
    const outRes = await postStock(tx, {
      tenantId: params.tenantId,
      companyId: params.companyId,
      itemId: params.itemId,
      warehouseId: params.sourceWarehouseId,
      postingDatetime: params.postingDatetime,
      actualQty: toDecimalString(new MoneyDecimal(params.qty).abs().neg(), 4),
      voucherType: "Stock Entry",
      voucherId: doc.id,
    });
    const unitCost = new MoneyDecimal(outRes.outgoingCost).div(new MoneyDecimal(params.qty).abs());
    const inRes = await postStock(tx, {
      tenantId: params.tenantId,
      companyId: params.companyId,
      itemId: params.itemId,
      warehouseId: params.targetWarehouseId,
      postingDatetime: params.postingDatetime,
      actualQty: toDecimalString(new MoneyDecimal(params.qty).abs(), 4),
      incomingRate: toDecimalString(unitCost, 4),
      voucherType: "Stock Entry",
      voucherId: doc.id,
    });
    await tx
      .update(stockEntries)
      .set({ totalValue: outRes.outgoingCost })
      .where(eq(stockEntries.id, doc.id));
    return { entry: { ...doc, totalValue: outRes.outgoingCost }, stockResult: inRes };
  }

  if (params.entryType === "RECONCILIATION") {
    if (!params.targetWarehouseId) throw new DomainError("VALIDATION", "Thiếu kho kiểm kê.");
    const [bin] = await tx
      .select()
      .from(bins)
      .where(and(eq(bins.itemId, params.itemId), eq(bins.warehouseId, params.targetWarehouseId)))
      .limit(1);
    const currentQty = new MoneyDecimal(bin?.actualQty ?? "0");
    const delta = new MoneyDecimal(params.qty).minus(currentQty);
    const recRes = await postStock(tx, {
      tenantId: params.tenantId,
      companyId: params.companyId,
      itemId: params.itemId,
      warehouseId: params.targetWarehouseId,
      postingDatetime: params.postingDatetime,
      actualQty: toDecimalString(delta, 4),
      incomingRate: params.incomingRate ?? bin?.valuationRate ?? "0",
      voucherType: "Stock Reconciliation",
      voucherId: doc.id,
    });
    return { entry: doc, stockResult: recRes };
  }

  if (params.entryType === "RECEIPT" || params.entryType === "PURCHASE_RECEIPT") {
    if (!params.targetWarehouseId) throw new DomainError("VALIDATION", "Thiếu kho nhập.");
    const res = await postStock(tx, {
      tenantId: params.tenantId,
      companyId: params.companyId,
      itemId: params.itemId,
      warehouseId: params.targetWarehouseId,
      postingDatetime: params.postingDatetime,
      actualQty: toDecimalString(new MoneyDecimal(params.qty).abs(), 4),
      incomingRate: params.incomingRate ?? "0",
      voucherType: params.entryType === "PURCHASE_RECEIPT" ? "Purchase Receipt" : "Stock Entry",
      voucherId: doc.id,
    });
    const addedVal = toDecimalString(
      new MoneyDecimal(params.qty).abs().times(params.incomingRate ?? "0"),
      4,
    );
    if (new MoneyDecimal(addedVal).gt(0)) {
      await postGL(tx, {
        tenantId: params.tenantId,
        companyId: params.companyId,
        postingDate,
        voucherType: params.entryType === "PURCHASE_RECEIPT" ? "Purchase Receipt" : "Stock Entry",
        voucherId: doc.id,
        entries: [
          { accountId: defaults.stockInHandAccountId, debit: addedVal, remarks: doc.name },
          { accountId: defaults.srbnbAccountId, credit: addedVal, remarks: doc.name },
        ],
      });
    }
    await tx
      .update(stockEntries)
      .set({ totalValue: addedVal, repostStatus: res.repostingAsync ? "reposting" : "completed" })
      .where(eq(stockEntries.id, doc.id));
    return { entry: { ...doc, totalValue: addedVal }, stockResult: res };
  }

  // ISSUE / DELIVERY_NOTE
  if (!params.sourceWarehouseId) throw new DomainError("VALIDATION", "Thiếu kho xuất.");
  const res = await postStock(tx, {
    tenantId: params.tenantId,
    companyId: params.companyId,
    itemId: params.itemId,
    warehouseId: params.sourceWarehouseId,
    postingDatetime: params.postingDatetime,
    actualQty: toDecimalString(new MoneyDecimal(params.qty).abs().neg(), 4),
    voucherType: params.entryType === "DELIVERY_NOTE" ? "Delivery Note" : "Stock Entry",
    voucherId: doc.id,
  });
  if (new MoneyDecimal(res.outgoingCost).gt(0)) {
    await postGL(tx, {
      tenantId: params.tenantId,
      companyId: params.companyId,
      postingDate,
      voucherType: params.entryType === "DELIVERY_NOTE" ? "Delivery Note" : "Stock Entry",
      voucherId: doc.id,
      entries: [
        { accountId: defaults.cogsAccountId, debit: res.outgoingCost, remarks: doc.name },
        { accountId: defaults.stockInHandAccountId, credit: res.outgoingCost, remarks: doc.name },
      ],
    });
  }
  await tx
    .update(stockEntries)
    .set({ totalValue: res.outgoingCost })
    .where(eq(stockEntries.id, doc.id));
  return { entry: { ...doc, totalValue: res.outgoingCost }, stockResult: res };
}
