"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight, Link2, Plus, ShoppingCart } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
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

interface OrderRow {
  readonly id: string;
  readonly name: string;
  readonly orderType: "QUOTATION" | "SALES_ORDER" | "RFQ" | "PURCHASE_ORDER";
  readonly partyName: string;
  readonly grandTotal: string;
  readonly perDelivered: string;
  readonly perReceived: string;
  readonly perBilled: string;
  readonly links: ReadonlyArray<{
    readonly id: string;
    readonly fromDoctype: string;
    readonly toDoctype: string;
  }>;
}

export default function OrdersPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useSession();

  const [orderType, setOrderType] = useState<"PURCHASE_ORDER" | "SALES_ORDER" | "QUOTATION">(
    "PURCHASE_ORDER",
  );
  const [partyName, setPartyName] = useState("Đối tác Thương mại");
  const [qty, setQty] = useState("10");
  const [rate, setRate] = useState("100.00");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ["orders-list", session.token],
    enabled: Boolean(session.token),
    queryFn: () => apiFetch<OrderRow[]>("/api/v1/orders"),
  });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      await apiFetch("/api/v1/orders", {
        method: "POST",
        body: JSON.stringify({
          companyId: session.activeCompanyId || undefined,
          orderType,
          partyName,
          transactionDate: "2026-06-15",
          lines: [{ itemCode: "SKU-THEP-01", qty, rate }],
        }),
      });
      toast.success("Đã tạo đơn hàng.");
      await queryClient.invalidateQueries({ queryKey: ["orders-list"] });
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Không thể tạo đơn hàng.");
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (path: string, body: Record<string, unknown>, successText: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await apiFetch(path, { method: "POST", body: JSON.stringify(body) });
      toast.success(successText);
      await queryClient.invalidateQueries({ queryKey: ["orders-list"] });
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Thao tác thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const orders = listQuery.data?.data ?? [];

  return (
    <ErpShell breadcrumbs={<span className="font-semibold">Đơn mua / bán & Chuỗi chứng từ</span>}>
      <PageHeader
        title="Mua / Bán đầy đủ (PO → PR → PI · SO → DN → SI)"
        subtitle="Tạo chứng từ kế tiếp từ đơn nguồn, theo dõi tiến độ giao/nhận/xuất hóa đơn và sơ đồ liên kết."
      />

      {!session.token ? (
        <div className="p-6">
          <ErrorState
            title="Cần đăng nhập"
            message="Vui lòng đăng nhập để quản lý đơn mua/bán."
            onRetry={() => router.push("/login")}
          />
        </div>
      ) : (
        <div className="space-y-6 p-6">
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4"
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
              <div>
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                  Loại chứng từ
                </label>
                <SelectInput
                  data-testid="order-type-select"
                  value={orderType}
                  onChange={(e) =>
                    setOrderType(e.target.value as "PURCHASE_ORDER" | "SALES_ORDER" | "QUOTATION")
                  }
                >
                  <option value="PURCHASE_ORDER">Purchase Order (PO)</option>
                  <option value="QUOTATION">Quotation (Báo giá)</option>
                  <option value="SALES_ORDER">Sales Order (SO)</option>
                </SelectInput>
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">Đối tác</label>
                <Input
                  data-testid="order-party-input"
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">Số lượng</label>
                <Input
                  data-testid="order-qty-input"
                  value={qty}
                  onChange={(e) => setQty(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">Đơn giá</label>
                <Input
                  data-testid="order-rate-input"
                  value={rate}
                  onChange={(e) => setRate(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>
              <div className="flex items-end">
                <Button
                  type="submit"
                  size="sm"
                  data-testid="order-create-btn"
                  disabled={busy}
                  className="w-full"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tạo đơn
                </Button>
              </div>
            </div>
            {errorMsg ? (
              <p role="alert" className="mt-2 text-[12px] text-[var(--danger)]">
                {errorMsg}
              </p>
            ) : null}
          </form>

          {listQuery.isLoading ? (
            <DataSkeleton rows={4} />
          ) : orders.length === 0 ? (
            <EmptyState
              icon={<ShoppingCart className="h-5 w-5" />}
              title="Chưa có đơn hàng nào"
              description="Tạo Purchase Order hoặc Sales Order ở biểu mẫu trên để chạy chuỗi chứng từ."
            />
          ) : (
            <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-card)] border border-[var(--border)]">
              {orders.map((o) => {
                const isPurchase = o.orderType === "PURCHASE_ORDER";
                const isSales = o.orderType === "SALES_ORDER";
                const stockPct = isPurchase ? o.perReceived : o.perDelivered;
                return (
                  <li
                    key={o.id}
                    data-testid="order-row"
                    className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 hover:bg-[var(--surface-subtle)]"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono text-[12px] font-semibold text-[var(--accent)]">
                          {o.name}
                        </span>
                        <span className="font-medium text-[var(--text)]">{o.partyName}</span>
                        <span className="font-mono text-[12px] text-[var(--text-muted)]">
                          Tổng: {o.grandTotal}
                        </span>
                      </div>
                      {isPurchase || isSales ? (
                        <div className="flex flex-wrap items-center gap-4 text-[11px] text-[var(--text-muted)]">
                          <span>
                            {isPurchase ? "Đã nhận" : "Đã giao"}:{" "}
                            <strong className="font-mono text-[var(--text)]">{stockPct}%</strong>
                          </span>
                          <span>
                            Đã xuất HĐ:{" "}
                            <strong className="font-mono text-[var(--text)]">{o.perBilled}%</strong>
                          </span>
                          {o.links.length > 0 ? (
                            <span className="inline-flex items-center gap-1 text-[var(--accent)]">
                              <Link2 className="h-3 w-3" />
                              {o.links.length} liên kết
                            </span>
                          ) : null}
                        </div>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2">
                      {o.orderType === "QUOTATION" ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          data-testid="order-convert-so"
                          disabled={busy}
                          onClick={() =>
                            void runAction(
                              `/api/v1/orders/${o.id}/convert`,
                              { targetOrderType: "SALES_ORDER" },
                              "Đã tạo Sales Order từ Quotation.",
                            )
                          }
                        >
                          Tạo từ… SO
                          <ArrowRight className="h-3 w-3" />
                        </Button>
                      ) : null}
                      {(isPurchase || isSales) && Number(stockPct) < 100 ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          data-testid="order-fulfill-btn"
                          disabled={busy}
                          onClick={() =>
                            void runAction(
                              `/api/v1/orders/${o.id}/fulfill`,
                              {},
                              isPurchase
                                ? "Đã tạo Purchase Receipt & nhập kho."
                                : "Đã tạo Delivery Note & xuất kho (COGS).",
                            )
                          }
                        >
                          {isPurchase ? "Tạo từ… Nhập kho (PR)" : "Tạo từ… Giao hàng (DN)"}
                        </Button>
                      ) : null}
                      {(isPurchase || isSales) && Number(o.perBilled) < 100 ? (
                        <Button
                          type="button"
                          size="sm"
                          data-testid="order-bill-btn"
                          disabled={busy}
                          onClick={() =>
                            void runAction(
                              `/api/v1/orders/${o.id}/bill`,
                              {},
                              "Đã tạo & ghi sổ Hóa đơn vào GL.",
                            )
                          }
                        >
                          {isPurchase ? "Tạo từ… Hóa đơn mua (PI)" : "Tạo từ… Hóa đơn bán (SI)"}
                        </Button>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </ErpShell>
  );
}
