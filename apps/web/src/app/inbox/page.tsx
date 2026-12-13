"use client";

import { useQuery } from "@tanstack/react-query";
import { Inbox } from "lucide-react";
import { useRouter } from "next/navigation";
import { DataSkeleton, EmptyState, ErrorState, PageHeader, StatusDot } from "@lass/ui";
import { ErpShell } from "@/components/erp-shell";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

interface WorkflowTaskItem {
  readonly id: string;
  readonly doctype: string;
  readonly documentId: string;
  readonly documentName: string;
  readonly workflowState: string;
  readonly assignedRole: string;
  readonly createdAt: string;
}

export default function InboxPage() {
  const router = useRouter();
  const session = useSession();

  const query = useQuery({
    queryKey: ["inbox-tasks", session.token],
    enabled: Boolean(session.token),
    queryFn: () => apiFetch<WorkflowTaskItem[]>("/api/v1/inbox/tasks"),
  });

  const tasks = query.data?.data ?? [];

  return (
    <ErpShell breadcrumbs={<span className="font-semibold">Hộp thư duyệt</span>}>
      <PageHeader
        title="Hộp thư phê duyệt"
        subtitle="Danh sách chứng từ đang chờ vai trò của bạn xử lý."
      />
      {!session.token ? (
        <div className="p-6">
          <ErrorState
            title="Cần đăng nhập"
            message="Vui lòng đăng nhập để xem danh sách tác vụ phê duyệt."
            onRetry={() => router.push("/login")}
          />
        </div>
      ) : query.isLoading ? (
        <DataSkeleton rows={5} />
      ) : query.isError ? (
        <div className="p-6">
          <ErrorState message={query.error.message} onRetry={() => void query.refetch()} />
        </div>
      ) : tasks.length === 0 ? (
        <div className="p-6">
          <EmptyState
            icon={<Inbox className="h-5 w-5" />}
            title="Hộp thư duyệt đang trống"
            description="Hiện không có chứng từ nào đang chờ bạn phê duyệt."
          />
        </div>
      ) : (
        <ul className="divide-y divide-[var(--border)]">
          {tasks.map((t) => (
            <li
              key={t.id}
              onClick={() => router.push(`/docs/${encodeURIComponent(t.doctype)}/${t.documentId}`)}
              className="flex h-[var(--row-height)] cursor-pointer items-center justify-between px-6 hover:bg-[var(--surface-subtle)]"
            >
              <div className="flex items-center gap-3">
                <span className="font-mono text-[12px] text-[var(--text-muted)]">
                  {t.documentName}
                </span>
                <span className="font-medium text-[var(--text)]">{t.doctype}</span>
              </div>
              <StatusDot tone="pending" label={t.workflowState} />
            </li>
          ))}
        </ul>
      )}
    </ErpShell>
  );
}
