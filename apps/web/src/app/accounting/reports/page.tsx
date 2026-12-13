"use client";

import { useQuery } from "@tanstack/react-query";
import { FileSpreadsheet } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, DataSkeleton, EmptyState, ErrorState, PageHeader, StatusDot } from "@lass/ui";
import { ErpShell } from "@/components/erp-shell";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

interface GlRow {
  readonly id: string;
  readonly postingDate: string;
  readonly accountCode: string;
  readonly accountName: string;
  readonly voucherType: string;
  readonly debit: string;
  readonly credit: string;
  readonly remarks: string | null;
}

interface TrialBalanceData {
  readonly rows: ReadonlyArray<{
    readonly accountId: string;
    readonly accountCode: string;
    readonly accountName: string;
    readonly debit: string;
    readonly credit: string;
    readonly netBalance: string;
  }>;
  readonly totalDebit: string;
  readonly totalCredit: string;
  readonly isBalanced: boolean;
}

export default function AccountingReportsPage() {
  const router = useRouter();
  const session = useSession();
  const [tab, setTab] = useState<"gl" | "tb">("gl");

  const qs = session.activeCompanyId ? `?companyId=${session.activeCompanyId}` : "";

  const glQuery = useQuery({
    queryKey: ["report-gl", qs, session.token],
    enabled: Boolean(session.token),
    queryFn: () => apiFetch<GlRow[]>(`/api/v1/accounting/reports/gl${qs}`),
  });

  const tbQuery = useQuery({
    queryKey: ["report-tb", qs, session.token],
    enabled: Boolean(session.token),
    queryFn: () => apiFetch<TrialBalanceData>(`/api/v1/accounting/reports/trial-balance${qs}`),
  });

  const glRows = glQuery.data?.data ?? [];
  const tb = tbQuery.data?.data;

  return (
    <ErpShell breadcrumbs={<span className="font-semibold">Sổ cái & Cân đối phát sinh</span>}>
      <PageHeader
        title="Báo cáo kế toán nền"
        subtitle="General Ledger đọc sổ cái gl_entry; Trial Balance đọc projection account_balance."
        meta={
          tb ? (
            <StatusDot
              tone={tb.isBalanced ? "submitted" : "cancelled"}
              label={tb.isBalanced ? "Cân đối" : "Mất cân đối"}
            />
          ) : null
        }
        actions={
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={tab === "gl" ? "default" : "secondary"}
              data-testid="tab-gl"
              onClick={() => setTab("gl")}
            >
              Sổ cái (GL)
            </Button>
            <Button
              type="button"
              size="sm"
              variant={tab === "tb" ? "default" : "secondary"}
              data-testid="tab-tb"
              onClick={() => setTab("tb")}
            >
              Cân đối (TB)
            </Button>
          </div>
        }
      />

      {!session.token ? (
        <div className="p-6">
          <ErrorState
            title="Cần đăng nhập"
            message="Vui lòng đăng nhập để xem báo cáo sổ cái."
            onRetry={() => router.push("/login")}
          />
        </div>
      ) : tab === "gl" ? (
        glQuery.isLoading ? (
          <DataSkeleton rows={6} />
        ) : glRows.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<FileSpreadsheet className="h-5 w-5" />}
              title="Chưa có bút toán sổ cái hiệu lực"
              description="Ghi sổ một Journal Entry để xem dữ liệu phát sinh tại đây."
            />
          </div>
        ) : (
          <div data-testid="gl-report-list" className="divide-y divide-[var(--border)]/60">
            {glRows.map((row) => (
              <div
                key={row.id}
                data-testid="gl-report-row"
                className="flex h-[var(--row-height)] items-center justify-between gap-4 px-6 hover:bg-[var(--surface-subtle)]"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className="font-mono text-[12px] text-[var(--text-muted)]">
                    {row.postingDate}
                  </span>
                  <span className="font-mono text-[12px] font-medium text-[var(--accent)]">
                    {row.accountCode}
                  </span>
                  <span className="truncate text-[var(--text)]">{row.accountName}</span>
                </div>
                <div className="flex items-center gap-6 font-mono text-[12px]">
                  <span className="w-28 text-right text-[var(--text)]">Dr {row.debit}</span>
                  <span className="w-28 text-right text-[var(--text-muted)]">Cr {row.credit}</span>
                </div>
              </div>
            ))}
          </div>
        )
      ) : tbQuery.isLoading || !tb ? (
        <DataSkeleton rows={6} />
      ) : (
        <div data-testid="tb-report-list" className="divide-y divide-[var(--border)]">
          {tb.rows.map((r) => (
            <div
              key={r.accountId}
              className="flex h-[var(--row-height)] items-center justify-between px-6 hover:bg-[var(--surface-subtle)]"
            >
              <div className="flex items-center gap-3">
                <span className="font-mono text-[12px] text-[var(--accent)]">{r.accountCode}</span>
                <span className="text-[var(--text)]">{r.accountName}</span>
              </div>
              <div className="flex items-center gap-6 font-mono text-[12px]">
                <span className="w-28 text-right">Dr {r.debit}</span>
                <span className="w-28 text-right">Cr {r.credit}</span>
                <span className="w-28 text-right font-semibold">Net {r.netBalance}</span>
              </div>
            </div>
          ))}
          <div
            data-testid="tb-totals"
            className="flex items-center justify-between bg-[var(--surface-subtle)] px-6 py-3 font-mono text-[13px] font-semibold"
          >
            <span>TỔNG CỘNG CÂN ĐỐI</span>
            <div className="flex items-center gap-6">
              <span>Dr {tb.totalDebit}</span>
              <span>Cr {tb.totalCredit}</span>
            </div>
          </div>
        </div>
      )}
    </ErpShell>
  );
}
