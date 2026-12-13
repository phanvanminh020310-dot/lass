"use client";

import { useQuery } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { parseAsString, useQueryState } from "nuqs";
import { Suspense, useState } from "react";
import {
  DataList,
  DataSkeleton,
  ErrorState,
  PageHeader,
  PeekPanel,
  StatusDot,
  type DataListGroupBy,
  type DataListRecord,
} from "@lass/ui";
import { ErpShell } from "@/components/erp-shell";
import { apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

interface DocListItem extends DataListRecord {
  readonly doctype: string;
  readonly companyId: string | null;
  readonly siteId: string | null;
  readonly data: Record<string, unknown>;
}

interface DocListMeta {
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
  readonly permissions: { readonly can_create: boolean };
}

function DocListContent() {
  const params = useParams<{ doctype: string }>();
  const doctype = decodeURIComponent(params.doctype);
  const router = useRouter();
  const session = useSession();

  const [search, setSearch] = useQueryState("q", parseAsString.withDefault(""));
  const [status, setStatus] = useQueryState("status", parseAsString.withDefault("all"));
  const [groupBy, setGroupBy] = useQueryState("group", parseAsString.withDefault("none"));
  const [sortDir, setSortDir] = useQueryState("sort", parseAsString.withDefault("desc"));
  const [peekDoc, setPeekDoc] = useState<DocListItem | null>(null);

  const queryParams = new URLSearchParams();
  if (search.trim()) queryParams.set("search", search.trim());
  if (status !== "all") queryParams.set("docstatus", status);
  if (sortDir === "asc" || sortDir === "desc") queryParams.set("sortDir", sortDir);
  if (session.activeCompanyId) queryParams.set("companyId", session.activeCompanyId);
  if (session.activeSiteId) queryParams.set("siteId", session.activeSiteId);

  const query = useQuery({
    queryKey: ["docs-list", doctype, queryParams.toString(), session.token],
    enabled: Boolean(session.token),
    queryFn: () =>
      apiFetch<DocListItem[], DocListMeta>(
        `/api/v1/docs/${encodeURIComponent(doctype)}?${queryParams.toString()}`,
      ),
  });

  const items = query.data?.data ?? [];
  const canCreate = query.data?.meta?.permissions.can_create ?? true;

  return (
    <ErpShell
      breadcrumbs={
        <span className="font-semibold tracking-[-0.01em] text-[var(--text)]">{doctype}</span>
      }
    >
      <PageHeader
        title={doctype}
        subtitle="Nhấn J/K để di chuyển, Space để xem nhanh, Enter để mở chi tiết."
      />

      {!session.ready ? (
        <DataSkeleton rows={6} />
      ) : !session.token ? (
        <div className="p-6">
          <ErrorState
            title="Phiên đăng nhập chưa sẵn sàng"
            message="Vui lòng đăng nhập để truy cập danh sách chứng từ."
            onRetry={() => router.push("/login")}
          />
        </div>
      ) : (
        <DataList
          items={items}
          isLoading={query.isLoading}
          error={query.isError ? query.error.message : null}
          onRetry={() => void query.refetch()}
          search={search}
          onSearchChange={(val) => void setSearch(val || null)}
          statusFilter={status}
          onStatusFilterChange={(val) => void setStatus(val === "all" ? null : val)}
          groupBy={groupBy as DataListGroupBy}
          onGroupByChange={(val) => void setGroupBy(val === "none" ? null : val)}
          sortDir={sortDir === "asc" ? "asc" : "desc"}
          onSortDirChange={(val) => void setSortDir(val)}
          canCreate={canCreate}
          onCreate={() => router.push(`/docs/${encodeURIComponent(doctype)}/new`)}
          onOpen={(item) => router.push(`/docs/${encodeURIComponent(doctype)}/${item.id}`)}
          onPeek={(item) => setPeekDoc(item)}
          emptyIcon={<FileText className="h-5 w-5" />}
          emptyTitle={`Chưa có bản ghi ${doctype}`}
          emptyDescription="Tạo chứng từ đầu tiên hoặc thay đổi điều kiện bộ lọc hiện tại."
          createLabel={`Tạo ${doctype}`}
        />
      )}

      <PeekPanel
        open={peekDoc !== null}
        onOpenChange={(open) => {
          if (!open) setPeekDoc(null);
        }}
        title={peekDoc?.title || peekDoc?.name || ""}
        subtitle={peekDoc?.name}
        onOpenFull={
          peekDoc
            ? () => {
                const target = peekDoc.id;
                setPeekDoc(null);
                router.push(`/docs/${encodeURIComponent(doctype)}/${target}`);
              }
            : undefined
        }
      >
        {peekDoc ? (
          <div className="space-y-4 text-[13px]">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <span className="text-[var(--text-muted)]">Trạng thái</span>
              <StatusDot
                tone={
                  peekDoc.docstatus === 1
                    ? "submitted"
                    : peekDoc.docstatus === 2
                      ? "cancelled"
                      : "draft"
                }
              />
            </div>
            <dl className="space-y-2">
              {Object.entries(peekDoc.data).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-2 text-[12px]">
                  <dt className="font-mono text-[var(--text-muted)]">{k}</dt>
                  <dd className="text-right font-medium text-[var(--text)]">{String(v ?? "")}</dd>
                </div>
              ))}
            </dl>
          </div>
        ) : null}
      </PeekPanel>
    </ErpShell>
  );
}

export default function DocListPage() {
  return (
    <Suspense fallback={<DataSkeleton rows={6} />}>
      <DocListContent />
    </Suspense>
  );
}
