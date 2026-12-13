"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Check, XCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import {
  Button,
  ConfirmDialog,
  DataSkeleton,
  EmptyState,
  ErrorState,
  PageHeader,
  StatusDot,
} from "@lass/ui";
import { ErpShell } from "@/components/erp-shell";
import { JeCreateForm, type AccountOption } from "@/components/je-create-form";
import { ApiClientError, apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

interface JournalEntryDoc {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly docstatus: number;
  readonly createdAt: string;
}

export default function JournalEntriesPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useSession();

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pendingAction, setPendingAction] = useState<{
    id: string;
    type: "submit" | "cancel";
  } | null>(null);

  const coaQuery = useQuery({
    queryKey: ["coa", session.activeCompanyId, session.token],
    enabled: Boolean(session.token),
    queryFn: () =>
      apiFetch<AccountOption[]>(
        `/api/v1/accounting/coa${session.activeCompanyId ? `?companyId=${session.activeCompanyId}` : ""}`,
      ),
  });

  const jeQuery = useQuery({
    queryKey: ["journal-entries", session.token],
    enabled: Boolean(session.token),
    queryFn: () => apiFetch<JournalEntryDoc[]>("/api/v1/accounting/journal-entries"),
  });

  const leafAccounts = (coaQuery.data?.data ?? []).filter((a) => !a.isGroup);
  const entries = jeQuery.data?.data ?? [];

  const runAction = async () => {
    if (!pendingAction) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await apiFetch(
        `/api/v1/accounting/journal-entries/${pendingAction.id}/${pendingAction.type}`,
        { method: "POST" },
      );
      toast.success(
        pendingAction.type === "submit"
          ? "Đã ghi sổ bút toán vào GL."
          : "Đã hủy và ghi bút toán đảo.",
      );
      setPendingAction(null);
      await queryClient.invalidateQueries({ queryKey: ["journal-entries"] });
    } catch (err) {
      setPendingAction(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : "Thao tác thất bại.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ErpShell
      breadcrumbs={<span className="font-semibold">Bút toán tổng hợp (Journal Entry)</span>}
    >
      <PageHeader
        title="Bút toán tổng hợp"
        subtitle="Ghi sổ tự động vào gl_entry (bất biến) và cập nhật số dư tài khoản trong cùng transaction."
      />

      {!session.token ? (
        <div className="p-6">
          <ErrorState
            title="Cần đăng nhập"
            message="Vui lòng đăng nhập để quản lý bút toán kế toán."
            onRetry={() => router.push("/login")}
          />
        </div>
      ) : (
        <div className="space-y-6 p-6">
          <JeCreateForm
            companyId={session.activeCompanyId}
            leafAccounts={leafAccounts}
            onCreated={async () => {
              await queryClient.invalidateQueries({ queryKey: ["journal-entries"] });
            }}
          />

          {errorMsg ? (
            <p role="alert" className="text-[12px] text-[var(--danger)]">
              {errorMsg}
            </p>
          ) : null}

          {jeQuery.isLoading ? (
            <DataSkeleton rows={5} />
          ) : entries.length === 0 ? (
            <EmptyState
              icon={<BookOpen className="h-5 w-5" />}
              title="Chưa có bút toán tổng hợp"
              description="Điền biểu mẫu phía trên để tạo bút toán đầu tiên."
            />
          ) : (
            <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-card)] border border-[var(--border)]">
              {entries.map((je) => (
                <li
                  key={je.id}
                  data-testid="je-row"
                  className="flex items-center justify-between gap-3 px-4 py-2.5 hover:bg-[var(--surface-subtle)]"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="font-mono text-[12px] text-[var(--text-muted)]">
                      {je.name}
                    </span>
                    <span className="truncate font-medium text-[var(--text)]">{je.title}</span>
                    <StatusDot
                      tone={
                        je.docstatus === 1
                          ? "submitted"
                          : je.docstatus === 2
                            ? "cancelled"
                            : "draft"
                      }
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    {je.docstatus === 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        data-testid="je-submit-btn"
                        disabled={busy}
                        onClick={() => setPendingAction({ id: je.id, type: "submit" })}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Ghi sổ
                      </Button>
                    ) : null}
                    {je.docstatus === 1 ? (
                      <Button
                        type="button"
                        variant="destructive"
                        size="sm"
                        data-testid="je-cancel-btn"
                        disabled={busy}
                        onClick={() => setPendingAction({ id: je.id, type: "cancel" })}
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        Hủy
                      </Button>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      <ConfirmDialog
        open={pendingAction !== null}
        onOpenChange={(open) => {
          if (!open) setPendingAction(null);
        }}
        title={pendingAction?.type === "submit" ? "Xác nhận ghi sổ GL" : "Xác nhận hủy bút toán"}
        description={
          pendingAction?.type === "submit"
            ? "Bút toán sẽ được ghi vào sổ cái gl_entry bất biến."
            : "Hệ thống sẽ sinh bút toán đảo (debit ↔ credit) để hủy hiệu lực."
        }
        confirmLabel={pendingAction?.type === "submit" ? "Ghi sổ" : "Hủy bút toán"}
        destructive={pendingAction?.type === "cancel"}
        busy={busy}
        onConfirm={() => void runAction()}
      />
    </ErpShell>
  );
}
