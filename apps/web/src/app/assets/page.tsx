"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Box, Check, ClipboardCheck, Play, Plus, Trash2 } from "lucide-react";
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
  StatusDot,
} from "@lass/ui";
import { ErpShell } from "@/components/erp-shell";
import { ApiClientError, apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

interface AssetRow {
  readonly id: string;
  readonly name: string;
  readonly assetName: string;
  readonly status: "draft" | "submitted" | "in_use" | "disposed";
  readonly custodian: string;
  readonly grossPurchaseAmount: string;
  readonly accumulatedDepreciation: string;
  readonly netBookValue: string;
  readonly usefulLifeMonths: number;
  readonly availableForUseDate: string;
}

export default function AssetsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useSession();

  const [assetName, setAssetName] = useState("Laptop ThinkPad X1");
  const [cost, setCost] = useState("12000000.00");
  const [salvage, setSalvage] = useState("1200000.00");
  const [months, setMonths] = useState("36");
  const [startDate, setStartDate] = useState("2026-01-01");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ["assets-list", session.token],
    enabled: Boolean(session.token),
    queryFn: () => apiFetch<AssetRow[]>("/api/v1/assets"),
  });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      await apiFetch("/api/v1/assets", {
        method: "POST",
        body: JSON.stringify({
          companyId: session.activeCompanyId || undefined,
          siteId: session.activeSiteId || null,
          assetName,
          grossPurchaseAmount: cost,
          salvageValue: salvage,
          usefulLifeMonths: Number.parseInt(months, 10),
          availableForUseDate: startDate,
        }),
      });
      toast.success("Đã tạo tài sản nháp.");
      await queryClient.invalidateQueries({ queryKey: ["assets-list"] });
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Tạo tài sản thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const runAction = async (path: string, body: Record<string, unknown>, msg: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await apiFetch(path, { method: "POST", body: JSON.stringify(body) });
      toast.success(msg);
      await queryClient.invalidateQueries({ queryKey: ["assets-list"] });
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Thao tác thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const rows = listQuery.data?.data ?? [];

  return (
    <ErpShell breadcrumbs={<span className="font-semibold">Quản lý Tài sản & Khấu hao</span>}>
      <PageHeader
        title="Tài sản cố định, Khấu hao & Thanh lý"
        subtitle="Ghi nhận TSCĐ (Dr 211/Cr 331), chạy khấu hao idempotent (Dr 6424/Cr 214), kiểm kê & thanh lý."
        actions={
          session.token ? (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              data-testid="asset-run-dep-btn"
              disabled={busy}
              onClick={() =>
                void runAction(
                  "/api/v1/assets/run-depreciation",
                  { companyId: session.activeCompanyId || undefined, asOfDate: "2026-02-01" },
                  "Đã chạy bút toán khấu hao đến 2026-02-01 (idempotent).",
                )
              }
            >
              <Play className="h-3.5 w-3.5" />
              Chạy khấu hao đến 02/2026
            </Button>
          ) : null
        }
      />

      {!session.token ? (
        <div className="p-6">
          <ErrorState
            title="Cần đăng nhập"
            message="Vui lòng đăng nhập để quản lý tài sản."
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
              <div className="md:col-span-2">
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                  Tên tài sản
                </label>
                <Input
                  data-testid="asset-name-input"
                  value={assetName}
                  onChange={(e) => setAssetName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                  Nguyên giá
                </label>
                <Input
                  data-testid="asset-cost-input"
                  value={cost}
                  onChange={(e) => setCost(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">Thu hồi</label>
                <Input
                  data-testid="asset-salvage-input"
                  value={salvage}
                  onChange={(e) => setSalvage(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">Số tháng</label>
                <Input
                  data-testid="asset-months-input"
                  value={months}
                  onChange={(e) => setMonths(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>
              <div className="flex items-end">
                <Button
                  type="submit"
                  size="sm"
                  data-testid="asset-create-btn"
                  disabled={busy}
                  className="w-full"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Tạo tài sản
                </Button>
              </div>
            </div>
            <div className="mt-2 flex items-center gap-3 text-[12px] text-[var(--text-muted)]">
              <label className="flex items-center gap-2">
                <span>Ngày sử dụng:</span>
                <Input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="h-7 w-40"
                />
              </label>
            </div>
            {errorMsg ? (
              <p role="alert" className="mt-2 text-[12px] text-[var(--danger)]">
                {errorMsg}
              </p>
            ) : null}
          </form>

          {listQuery.isLoading ? (
            <DataSkeleton rows={4} />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={<Box className="h-5 w-5" />}
              title="Chưa có tài sản cố định nào"
              description="Tạo tài sản ở biểu mẫu phía trên để sinh lịch khấu hao tự động."
            />
          ) : (
            <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-card)] border border-[var(--border)]">
              {rows.map((a) => (
                <li
                  key={a.id}
                  data-testid="asset-row"
                  className="flex flex-wrap items-center justify-between gap-4 px-4 py-3 hover:bg-[var(--surface-subtle)]"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-[12px] font-semibold text-[var(--accent)]">
                        {a.name}
                      </span>
                      <span className="font-medium text-[var(--text)]">{a.assetName}</span>
                      <StatusDot
                        tone={
                          a.status === "in_use"
                            ? "submitted"
                            : a.status === "disposed"
                              ? "cancelled"
                              : "draft"
                        }
                        label={
                          a.status === "in_use"
                            ? "Đang sử dụng"
                            : a.status === "disposed"
                              ? "Đã thanh lý"
                              : "Nháp"
                        }
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-[var(--text-muted)]">
                      <span>Nguyên giá: {a.grossPurchaseAmount}</span>
                      <span>Hao mòn: {a.accumulatedDepreciation}</span>
                      <span className="font-semibold text-[var(--text)]">
                        NBV: {a.netBookValue}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {a.status === "draft" ? (
                      <Button
                        type="button"
                        size="sm"
                        data-testid="asset-submit-btn"
                        disabled={busy}
                        onClick={() =>
                          void runAction(
                            `/api/v1/assets/${a.id}/submit`,
                            {},
                            "Đã ghi sổ tài sản & sinh lịch khấu hao.",
                          )
                        }
                      >
                        <Check className="h-3.5 w-3.5" />
                        Ghi sổ TSCĐ
                      </Button>
                    ) : null}
                    {a.status === "in_use" ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          data-testid="asset-stocktake-btn"
                          disabled={busy}
                          onClick={() =>
                            void runAction(
                              `/api/v1/assets/${a.id}/stocktake`,
                              { countedStatus: "FOUND" },
                              "Đã ghi nhận kiểm kê tài sản: Hiện hữu.",
                            )
                          }
                        >
                          <ClipboardCheck className="h-3.5 w-3.5" />
                          Kiểm kê
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="destructive"
                          data-testid="asset-dispose-btn"
                          disabled={busy}
                          onClick={() =>
                            void runAction(
                              `/api/v1/assets/${a.id}/dispose`,
                              { disposalDate: "2026-02-28", saleAmount: "12000000.00" },
                              "Đã thanh lý tài sản & hạch toán lãi/lỗ.",
                            )
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Thanh lý
                        </Button>
                      </>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </ErpShell>
  );
}
