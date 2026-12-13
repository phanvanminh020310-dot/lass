"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRightLeft, Warehouse } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  Button,
  DataSkeleton,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  SelectInput,
} from "@lass/ui";
import { ErpShell } from "@/components/erp-shell";
import { ApiClientError, apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

interface StockMasters {
  readonly warehouses: ReadonlyArray<{
    readonly id: string;
    readonly code: string;
    readonly name: string;
  }>;
  readonly items: ReadonlyArray<{
    readonly id: string;
    readonly itemCode: string;
    readonly itemName: string;
  }>;
}

interface BinRow {
  readonly itemId: string;
  readonly itemCode: string;
  readonly itemName: string;
  readonly warehouseCode: string;
  readonly warehouseName: string;
  readonly actualQty: string;
  readonly valuationRate: string;
  readonly stockValue: string;
}

interface SleRow {
  readonly id: string;
  readonly itemCode: string;
  readonly warehouseCode: string;
  readonly actualQty: string;
  readonly valuationRate: string;
  readonly qtyAfterTransaction: string;
  readonly stockValue: string;
  readonly voucherType: string;
}

export default function StockPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useSession();

  const [entryType, setEntryType] = useState<"PURCHASE_RECEIPT" | "DELIVERY_NOTE">(
    "PURCHASE_RECEIPT",
  );
  const [itemId, setItemId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [qty, setQty] = useState("10");
  const [rate, setRate] = useState("100.00");
  const [lastOutgoingCost, setLastOutgoingCost] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mastersQuery = useQuery({
    queryKey: ["stock-masters", session.token],
    enabled: Boolean(session.token),
    queryFn: () => apiFetch<StockMasters>("/api/v1/stock/masters"),
  });

  const balanceQuery = useQuery({
    queryKey: ["stock-balance", session.activeCompanyId, session.token],
    enabled: Boolean(session.token),
    queryFn: () =>
      apiFetch<BinRow[]>(
        `/api/v1/stock/balance${session.activeCompanyId ? `?companyId=${session.activeCompanyId}` : ""}`,
      ),
  });

  const ledgerQuery = useQuery({
    queryKey: ["stock-ledger", session.activeCompanyId, session.token],
    enabled: Boolean(session.token),
    queryFn: () =>
      apiFetch<SleRow[]>(
        `/api/v1/stock/ledger${session.activeCompanyId ? `?companyId=${session.activeCompanyId}` : ""}`,
      ),
  });

  const masters = mastersQuery.data?.data;

  useEffect(() => {
    if (masters) {
      if (!itemId && masters.items[0]) setItemId(masters.items[0].id);
      if (!warehouseId && masters.warehouses[0]) setWarehouseId(masters.warehouses[0].id);
    }
  }, [masters, itemId, warehouseId]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ stockResult: { outgoingCost: string } }>(
        "/api/v1/stock/entries",
        {
          method: "POST",
          body: JSON.stringify({
            companyId: session.activeCompanyId || undefined,
            entryType,
            itemId,
            targetWarehouseId: entryType === "PURCHASE_RECEIPT" ? warehouseId : null,
            sourceWarehouseId: entryType === "DELIVERY_NOTE" ? warehouseId : null,
            qty,
            incomingRate: entryType === "PURCHASE_RECEIPT" ? rate : undefined,
          }),
        },
      );
      if (entryType === "DELIVERY_NOTE") {
        setLastOutgoingCost(res.data.stockResult.outgoingCost);
      }
      toast.success(
        entryType === "PURCHASE_RECEIPT"
          ? "Đã nhập kho và ghi sổ GL."
          : "Đã xuất kho theo giá vốn thực.",
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["stock-balance"] }),
        queryClient.invalidateQueries({ queryKey: ["stock-ledger"] }),
      ]);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Thao tác kho thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const binsList = balanceQuery.data?.data ?? [];
  const ledgerList = ledgerQuery.data?.data ?? [];

  return (
    <ErpShell breadcrumbs={<span className="font-semibold">Kho & Định giá tồn kho</span>}>
      <PageHeader
        title="Sổ cái kho & Định giá (Moving Average / FIFO)"
        subtitle="Mọi giao dịch nhập/xuất dùng advisory lock ngăn tồn âm và hạch toán GL kho vĩnh viễn."
      />

      {!session.token ? (
        <div className="p-6">
          <ErrorState
            title="Cần đăng nhập"
            message="Vui lòng đăng nhập để thao tác kho."
            onRetry={() => router.push("/login")}
          />
        </div>
      ) : (
        <div className="space-y-6 p-6">
          <form
            onSubmit={(e) => void handleSubmit(e)}
            className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4"
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
              <div>
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">Nghiệp vụ</label>
                <SelectInput
                  data-testid="stock-entry-type"
                  value={entryType}
                  onChange={(e) =>
                    setEntryType(e.target.value as "PURCHASE_RECEIPT" | "DELIVERY_NOTE")
                  }
                >
                  <option value="PURCHASE_RECEIPT">Nhập kho (Receipt)</option>
                  <option value="DELIVERY_NOTE">Xuất kho (Delivery)</option>
                </SelectInput>
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">Hàng hóa</label>
                <SelectInput
                  data-testid="stock-item-select"
                  value={itemId}
                  onChange={(e) => setItemId(e.target.value)}
                >
                  {(masters?.items ?? []).map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.itemCode} — {it.itemName}
                    </option>
                  ))}
                </SelectInput>
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">Kho</label>
                <SelectInput
                  data-testid="stock-wh-select"
                  value={warehouseId}
                  onChange={(e) => setWarehouseId(e.target.value)}
                >
                  {(masters?.warehouses ?? []).map((wh) => (
                    <option key={wh.id} value={wh.id}>
                      {wh.code} — {wh.name}
                    </option>
                  ))}
                </SelectInput>
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">Số lượng</label>
                <Input
                  data-testid="stock-qty-input"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                  Đơn giá nhập
                </label>
                <Input
                  data-testid="stock-rate-input"
                  disabled={entryType === "DELIVERY_NOTE"}
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                  className="font-mono"
                />
              </div>
              <div className="flex items-end">
                <Button
                  type="submit"
                  size="sm"
                  data-testid="stock-submit-btn"
                  disabled={busy || !itemId || !warehouseId}
                  className="w-full"
                >
                  <ArrowRightLeft className="h-3.5 w-3.5" />
                  Ghi sổ kho
                </Button>
              </div>
            </div>

            {lastOutgoingCost ? (
              <p
                data-testid="stock-last-cogs"
                className="mt-2 font-mono text-[12px] text-[var(--success)]"
              >
                Giá vốn xuất gần nhất (COGS): {lastOutgoingCost}
              </p>
            ) : null}

            {errorMsg ? (
              <p role="alert" className="mt-2 text-[12px] text-[var(--danger)]">
                {errorMsg}
              </p>
            ) : null}
          </form>

          <section className="space-y-2">
            <h2 className="text-[13px] font-semibold text-[var(--text)]">Tồn kho hiện tại (Bin)</h2>
            {balanceQuery.isLoading ? (
              <DataSkeleton rows={3} />
            ) : binsList.length === 0 ? (
              <EmptyState
                icon={<Warehouse className="h-5 w-5" />}
                title="Chưa có tồn kho"
                description="Thực hiện nhập kho để xem số lượng, đơn giá bình quân và giá trị tồn."
              />
            ) : (
              <ul
                data-testid="stock-bins-list"
                className="divide-y divide-[var(--border)] rounded-[var(--radius-card)] border border-[var(--border)]"
              >
                {binsList.map((b) => (
                  <li
                    key={`${b.itemId}-${b.warehouseCode}`}
                    data-testid="stock-bin-row"
                    className="flex items-center justify-between px-4 py-2.5 text-[13px]"
                  >
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-[12px] text-[var(--accent)]">
                        {b.itemCode}
                      </span>
                      <span className="font-medium text-[var(--text)]">{b.itemName}</span>
                      <span className="font-mono text-[11px] text-[var(--text-muted)]">
                        @ {b.warehouseCode}
                      </span>
                    </div>
                    <div className="flex items-center gap-5 font-mono text-[12px]">
                      <span>SL: {b.actualQty}</span>
                      <span>Đơn giá: {b.valuationRate}</span>
                      <span className="font-semibold text-[var(--text)]">
                        Giá trị: {b.stockValue}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-2">
            <h2 className="text-[13px] font-semibold text-[var(--text)]">
              Sổ cái kho ({ledgerList.length})
            </h2>
            <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-card)] border border-[var(--border)]">
              {ledgerList.map((s) => (
                <li
                  key={s.id}
                  className="flex items-center justify-between px-4 py-2 font-mono text-[12px]"
                >
                  <span>
                    {s.voucherType} · {s.itemCode} @ {s.warehouseCode}
                  </span>
                  <span>
                    Δ {s.actualQty} → Tồn {s.qtyAfterTransaction} @ {s.valuationRate} (={" "}
                    {s.stockValue})
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </ErpShell>
  );
}
