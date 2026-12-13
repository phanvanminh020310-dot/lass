"use client";

import type { DocTypeDef } from "@lass/meta";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ActionBar,
  Button,
  ChildGrid,
  ConfirmDialog,
  DataSkeleton,
  DocForm,
  ErrorState,
  PageHeader,
  StatusDot,
  TimelinePanel,
  type ChildGridRow,
  type LinkOption,
} from "@lass/ui";
import { ErpShell } from "@/components/erp-shell";
import { ApiClientError, apiFetch } from "@/lib/api";
import {
  getDoctypeLabel,
  INVOICE_ITEM_COLUMNS,
  type DocDetailDto,
  type TimelineDataDto,
} from "@/lib/doc-types";
import { useSession } from "@/lib/session";

export default function DocDetailPage() {
  const params = useParams<{ doctype: string; id: string }>();
  const doctype = decodeURIComponent(params.doctype);
  const docId = params.id;
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useSession();

  const [values, setValues] = useState<Record<string, unknown>>({});
  const [rows, setRows] = useState<ChildGridRow[]>([]);
  const [dirty, setDirty] = useState(false);
  const [saveStatus, setSaveStatus] = useState<"idle" | "saving" | "saved">("idle");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<"submit" | "cancel" | null>(null);
  const autosaveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const metaQuery = useQuery({
    queryKey: ["meta", doctype, session.token],
    enabled: Boolean(session.token),
    queryFn: () => apiFetch<DocTypeDef>(`/api/v1/meta/${encodeURIComponent(doctype)}`),
  });

  const docQuery = useQuery({
    queryKey: ["doc-detail", doctype, docId, session.token],
    enabled: Boolean(session.token),
    queryFn: () => apiFetch<DocDetailDto>(`/api/v1/docs/${encodeURIComponent(doctype)}/${docId}`),
  });

  const timelineQuery = useQuery({
    queryKey: ["doc-timeline", doctype, docId, session.token],
    enabled: Boolean(session.token),
    queryFn: () =>
      apiFetch<TimelineDataDto>(`/api/v1/docs/${encodeURIComponent(doctype)}/${docId}/timeline`),
  });

  const doc = docQuery.data?.data;
  const meta = metaQuery.data?.data;
  const hasItemsTable = meta?.fields.some((f) => f.fieldtype === "Table") ?? false;

  useEffect(() => {
    if (doc) {
      setValues(doc.data);
      setRows([...doc.items]);
      setDirty(false);
    }
  }, [doc]);

  const fetchLinkOptions = useCallback(
    async (targetDoctype: string, query: string): Promise<readonly LinkOption[]> => {
      const res = await apiFetch<LinkOption[]>(
        `/api/v1/links/${encodeURIComponent(targetDoctype)}?q=${encodeURIComponent(query)}`,
      );
      return res.data;
    },
    [],
  );

  const refreshAll = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["doc-detail", doctype, docId] }),
      queryClient.invalidateQueries({ queryKey: ["doc-timeline", doctype, docId] }),
    ]);
  }, [docId, doctype, queryClient]);

  const handleSave = useCallback(async () => {
    if (!doc || !meta) return;
    setSaveStatus("saving");
    setErrorMsg(null);
    try {
      const titleVal = String(values[meta.titleField] ?? doc.title);
      await apiFetch<DocDetailDto>(`/api/v1/docs/${encodeURIComponent(doctype)}/${doc.id}`, {
        method: "PATCH",
        headers: { "if-match": String(doc.version) },
        body: JSON.stringify({
          title: titleVal,
          data: values,
          items: hasItemsTable && doc.docstatus === 0 ? rows : undefined,
        }),
      });
      setDirty(false);
      setSaveStatus("saved");
      await refreshAll();
    } catch (err) {
      setSaveStatus("idle");
      setErrorMsg(err instanceof ApiClientError ? err.message : "Lưu chứng từ thất bại.");
    }
  }, [doc, doctype, hasItemsTable, meta, refreshAll, rows, values]);

  // Debounced 1.5s autosave for drafts (docstatus === 0, AGENTS.md §5)
  useEffect(() => {
    if (!dirty || !doc || doc.docstatus !== 0 || !doc.permissions.can_write) return;
    if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    autosaveTimer.current = setTimeout(() => {
      void handleSave();
    }, 1500);
    return () => {
      if (autosaveTimer.current) clearTimeout(autosaveTimer.current);
    };
  }, [dirty, doc, handleSave]);

  const runLifecycleAction = async (action: "submit" | "cancel" | "amend") => {
    if (!doc) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<DocDetailDto>(
        `/api/v1/docs/${encodeURIComponent(doctype)}/${doc.id}/${action}`,
        { method: "POST" },
      );
      setConfirmAction(null);
      if (action === "amend") {
        toast.success(`Đã tạo bản sửa đổi ${res.data.name}.`);
        router.push(`/docs/${encodeURIComponent(doctype)}/${res.data.id}`);
        return;
      }
      toast.success(action === "submit" ? "Đã ghi sổ chứng từ." : "Đã hủy chứng từ.");
      await refreshAll();
    } catch (err) {
      setConfirmAction(null);
      setErrorMsg(err instanceof ApiClientError ? err.message : "Thao tác thất bại.");
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSave();
      } else if (
        (e.metaKey || e.ctrlKey) &&
        e.key === "Enter" &&
        doc?.docstatus === 0 &&
        doc.permissions.can_submit
      ) {
        e.preventDefault();
        setConfirmAction("submit");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [doc, handleSave]);

  if (docQuery.isLoading || metaQuery.isLoading) {
    return (
      <ErpShell>
        <DataSkeleton rows={8} />
      </ErpShell>
    );
  }

  if (docQuery.isError || !doc || !meta) {
    return (
      <ErpShell>
        <div className="p-6">
          <ErrorState
            message={docQuery.error?.message ?? "Không tìm thấy chứng từ."}
            onRetry={() => void docQuery.refetch()}
          />
        </div>
      </ErpShell>
    );
  }

  return (
    <ErpShell
      breadcrumbs={
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => router.push(`/docs/${encodeURIComponent(doctype)}`)}
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {getDoctypeLabel(doctype)}
          </Button>
          <span className="text-[var(--text-muted)]">/</span>
          <span className="font-mono text-[12px] font-medium text-[var(--text)]">{doc.name}</span>
        </div>
      }
    >
      <PageHeader
        title={doc.title || doc.name}
        subtitle={`Mã chứng từ: ${doc.name} · Phiên bản v${doc.version}`}
        meta={
          <StatusDot
            tone={doc.docstatus === 1 ? "submitted" : doc.docstatus === 2 ? "cancelled" : "draft"}
          />
        }
      />

      <ActionBar
        docstatus={doc.docstatus}
        isSubmittable={meta.isSubmittable}
        permissions={doc.permissions}
        saveStatus={saveStatus}
        busy={busy}
        onSave={() => void handleSave()}
        onSubmit={() => setConfirmAction("submit")}
        onCancel={() => setConfirmAction("cancel")}
        onAmend={() => void runLifecycleAction("amend")}
      />

      {errorMsg ? (
        <div
          role="alert"
          className="mx-6 mt-4 rounded-[var(--radius-control)] border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-2.5 text-[13px] text-[var(--danger)]"
        >
          {errorMsg}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-6 p-6 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <DocForm
            docType={meta}
            docstatus={doc.docstatus}
            values={values}
            onChange={(field, val) => {
              setValues((prev) => ({ ...prev, [field]: val }));
              setDirty(true);
            }}
            fetchLinkOptions={fetchLinkOptions}
          />

          {hasItemsTable ? (
            <div className="space-y-2">
              <h2 className="text-[13px] font-semibold text-[var(--text)]">Chi tiết hàng hóa</h2>
              <ChildGrid
                columns={INVOICE_ITEM_COLUMNS}
                rows={rows}
                onChange={(nextRows) => {
                  setRows(nextRows);
                  setDirty(true);
                }}
                readOnly={doc.docstatus !== 0 || !doc.permissions.can_write}
                serverTotals={doc.serverTotals}
              />
            </div>
          ) : null}
        </div>

        <aside className="space-y-4">
          <TimelinePanel
            audit={timelineQuery.data?.data.audit ?? []}
            comments={timelineQuery.data?.data.comments ?? []}
            attachments={timelineQuery.data?.data.attachments ?? []}
            onAddComment={async (body) => {
              await apiFetch(`/api/v1/docs/${encodeURIComponent(doctype)}/${doc.id}/comments`, {
                method: "POST",
                body: JSON.stringify({ body }),
              });
              await timelineQuery.refetch();
            }}
            onAddAttachment={async (fileName, mimeType, sizeBytes) => {
              await apiFetch(`/api/v1/docs/${encodeURIComponent(doctype)}/${doc.id}/attachments`, {
                method: "POST",
                body: JSON.stringify({ fileName, mimeType, sizeBytes }),
              });
              await timelineQuery.refetch();
            }}
          />
        </aside>
      </div>

      <ConfirmDialog
        open={confirmAction !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmAction(null);
        }}
        title={confirmAction === "submit" ? "Xác nhận ghi sổ chứng từ" : "Xác nhận hủy chứng từ"}
        description={
          confirmAction === "submit"
            ? "Sau khi ghi sổ, các trường chính sẽ bị khóa chỉ đọc (trừ trường cho phép sau ghi sổ)."
            : "Hủy chứng từ sẽ ghi bút toán đảo và chuyển trạng thái sang Đã hủy."
        }
        confirmLabel={confirmAction === "submit" ? "Ghi sổ" : "Hủy chứng từ"}
        destructive={confirmAction === "cancel"}
        busy={busy}
        onConfirm={() => {
          if (confirmAction) void runLifecycleAction(confirmAction);
        }}
      />
    </ErpShell>
  );
}
