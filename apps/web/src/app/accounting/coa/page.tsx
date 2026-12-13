"use client";

import { useQuery } from "@tanstack/react-query";
import { Folder, FolderTree, FileDigit } from "lucide-react";
import { useRouter } from "next/navigation";
import { DataSkeleton, EmptyState, ErrorState, PageHeader } from "@lass/ui";
import { ErpShell } from "@/components/erp-shell";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

interface AccountNode {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly rootType: string;
  readonly accountType: string | null;
  readonly isGroup: boolean;
  readonly path: string;
  readonly accountCurrency: string;
}

export default function CoaPage() {
  const router = useRouter();
  const session = useSession();

  const query = useQuery({
    queryKey: ["coa", session.activeCompanyId, session.token],
    enabled: Boolean(session.token),
    queryFn: () => {
      const qs = session.activeCompanyId ? `?companyId=${session.activeCompanyId}` : "";
      return apiFetch<AccountNode[]>(`/api/v1/accounting/coa${qs}`);
    },
  });

  const rows = query.data?.data ?? [];

  return (
    <ErpShell breadcrumbs={<span className="font-semibold">Hệ thống tài khoản (COA)</span>}>
      <PageHeader
        title="Hệ thống tài khoản kế toán"
        subtitle="Cấu trúc cây ltree đa cấp theo từng công ty."
      />

      {!session.token ? (
        <div className="p-6">
          <ErrorState
            title="Cần đăng nhập"
            message="Vui lòng đăng nhập để xem hệ thống tài khoản."
            onRetry={() => router.push("/login")}
          />
        </div>
      ) : query.isLoading ? (
        <DataSkeleton rows={8} />
      ) : query.isError ? (
        <div className="p-6">
          <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
        </div>
      ) : rows.length === 0 ? (
        <div className="p-6">
          <EmptyState
            icon={<FolderTree className="h-5 w-5" />}
            title="Chưa có tài khoản kế toán"
            description="Chạy seed hoặc tạo tài khoản gốc để bắt đầu."
          />
        </div>
      ) : (
        <ul data-testid="coa-tree" className="divide-y divide-[var(--border)]/60">
          {rows.map((acc) => {
            const depth = Math.max(0, acc.path.split(".").length - 1);
            return (
              <li
                key={acc.id}
                data-testid="coa-row"
                style={{ paddingLeft: `${24 + depth * 24}px` }}
                className="flex h-[var(--row-height)] items-center justify-between pr-6 hover:bg-[var(--surface-subtle)]"
              >
                <div className="flex items-center gap-2">
                  {acc.isGroup ? (
                    <Folder className="h-3.5 w-3.5 text-[var(--accent)]" />
                  ) : (
                    <FileDigit className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                  )}
                  <span className="font-mono text-[12px] font-medium text-[var(--text-muted)]">
                    {acc.code}
                  </span>
                  <span
                    className={
                      acc.isGroup ? "font-semibold text-[var(--text)]" : "text-[var(--text)]"
                    }
                  >
                    {acc.name}
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[12px]">
                  {acc.accountType ? (
                    <span className="rounded bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[11px] text-[var(--text-muted)]">
                      {acc.accountType}
                    </span>
                  ) : null}
                  <span className="w-16 text-right font-mono text-[11px] text-[var(--text-muted)]">
                    {acc.rootType}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </ErpShell>
  );
}
