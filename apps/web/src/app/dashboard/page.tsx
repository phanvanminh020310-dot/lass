"use client";

import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { DataSkeleton, ErrorState, PageHeader, StatusDot } from "@lass/ui";
import { ErpShell } from "@/components/erp-shell";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

interface DashboardMetrics {
  readonly role: string;
  readonly companyName: string;
  readonly totalIncome: string;
  readonly netProfit: string;
  readonly totalAssets: string;
  readonly balanceSheetBalanced: boolean;
  readonly netCashFlow: string;
  readonly totalStockValue: string;
  readonly activeAssetCount: number;
  readonly totalAssetNbv: string;
  readonly openReceivables: string;
  readonly openInboxTasks: number;
}

interface FinancialStatementsDto {
  readonly pnl: {
    readonly totalIncome: string;
    readonly totalExpense: string;
    readonly netProfit: string;
  };
  readonly balanceSheet: {
    readonly totalAssets: string;
    readonly totalLiabilities: string;
    readonly totalEquity: string;
    readonly totalLiabilitiesAndEquity: string;
    readonly isBalanced: boolean;
  };
  readonly cashFlow: {
    readonly operating: string;
    readonly investing: string;
    readonly financing: string;
    readonly netCashFlow: string;
  };
}

export default function DashboardPage() {
  const router = useRouter();
  const session = useSession();
  const qs = session.activeCompanyId ? `?companyId=${session.activeCompanyId}` : "";

  const dashQuery = useQuery({
    queryKey: ["dashboard", qs, session.token],
    enabled: Boolean(session.token),
    queryFn: () => apiFetch<DashboardMetrics>(`/api/v1/dashboard${qs}`),
  });

  const fsQuery = useQuery({
    queryKey: ["financial-statements", qs, session.token],
    enabled: Boolean(session.token),
    queryFn: () => apiFetch<FinancialStatementsDto>(`/api/v1/reports/financial${qs}`),
  });

  const m = dashQuery.data?.data;
  const fs = fsQuery.data?.data;

  return (
    <ErpShell breadcrumbs={<span className="font-semibold">Dashboard & Báo cáo tài chính</span>}>
      <PageHeader
        title="Dashboard điều hành & P&L / Balance Sheet / Cash Flow"
        subtitle="100% số liệu trực tiếp từ PostgreSQL projection (account_balance, bins, assets) — không mock."
        meta={
          m ? (
            <StatusDot
              tone={m.balanceSheetBalanced ? "submitted" : "cancelled"}
              label={m.balanceSheetBalanced ? "Bảng cân đối: Cân" : "Mất cân đối"}
            />
          ) : null
        }
      />

      {!session.token ? (
        <div className="p-6">
          <ErrorState
            title="Cần đăng nhập"
            message="Vui lòng đăng nhập để xem Dashboard điều hành."
            onRetry={() => router.push("/login")}
          />
        </div>
      ) : dashQuery.isLoading || !m ? (
        <DataSkeleton rows={6} />
      ) : (
        <div className="space-y-6 p-6">
          <div data-testid="dashboard-cards" className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[
              { label: "Doanh thu (P&L)", value: m.totalIncome },
              { label: "Lợi nhuận thuần", value: m.netProfit },
              { label: "Giá trị tồn kho", value: m.totalStockValue },
              { label: "Giá trị còn lại TSCĐ", value: m.totalAssetNbv },
              { label: "Lưu chuyển tiền thuần", value: m.netCashFlow },
              { label: "Công nợ đang mở", value: m.openReceivables },
              { label: "Số lượng tài sản", value: String(m.activeAssetCount) },
              { label: "Tác vụ chờ duyệt", value: String(m.openInboxTasks) },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg)] p-3.5"
              >
                <div className="text-[11px] font-medium text-[var(--text-muted)]">{card.label}</div>
                <div className="mt-1 font-mono text-[15px] font-semibold text-[var(--text)]">
                  {card.value}
                </div>
              </div>
            ))}
          </div>

          {fs ? (
            <div
              data-testid="financial-statements"
              className="grid grid-cols-1 gap-4 md:grid-cols-3"
            >
              <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-[13px]">
                <h2 className="font-semibold text-[var(--text)]">Kết quả kinh doanh (P&amp;L)</h2>
                <dl className="mt-3 space-y-1.5 font-mono text-[12px]">
                  <div className="flex justify-between">
                    <dt className="text-[var(--text-muted)]">Doanh thu</dt>
                    <dd>{fs.pnl.totalIncome}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--text-muted)]">Chi phí</dt>
                    <dd>{fs.pnl.totalExpense}</dd>
                  </div>
                  <div className="flex justify-between border-t border-[var(--border)] pt-1.5 font-semibold">
                    <dt>Lãi / Lỗ thuần</dt>
                    <dd className="text-[var(--accent)]">{fs.pnl.netProfit}</dd>
                  </div>
                </dl>
              </section>

              <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-[13px]">
                <h2 className="font-semibold text-[var(--text)]">Bảng cân đối kế toán (BS)</h2>
                <dl className="mt-3 space-y-1.5 font-mono text-[12px]">
                  <div className="flex justify-between">
                    <dt className="text-[var(--text-muted)]">Tổng Tài sản</dt>
                    <dd>{fs.balanceSheet.totalAssets}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--text-muted)]">Nợ phải trả</dt>
                    <dd>{fs.balanceSheet.totalLiabilities}</dd>
                  </div>
                  <div className="flex justify-between border-t border-[var(--border)] pt-1.5 font-semibold">
                    <dt>Tổng Nguồn vốn</dt>
                    <dd className="text-[var(--success)]">
                      {fs.balanceSheet.totalLiabilitiesAndEquity}
                    </dd>
                  </div>
                </dl>
              </section>

              <section className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-[13px]">
                <h2 className="font-semibold text-[var(--text)]">Lưu chuyển tiền tệ (CF)</h2>
                <dl className="mt-3 space-y-1.5 font-mono text-[12px]">
                  <div className="flex justify-between">
                    <dt className="text-[var(--text-muted)]">HĐ Kinh doanh</dt>
                    <dd>{fs.cashFlow.operating}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[var(--text-muted)]">HĐ Đầu tư</dt>
                    <dd>{fs.cashFlow.investing}</dd>
                  </div>
                  <div className="flex justify-between border-t border-[var(--border)] pt-1.5 font-semibold">
                    <dt>Thuần trong kỳ</dt>
                    <dd>{fs.cashFlow.netCashFlow}</dd>
                  </div>
                </dl>
              </section>
            </div>
          ) : null}
        </div>
      )}
    </ErpShell>
  );
}
