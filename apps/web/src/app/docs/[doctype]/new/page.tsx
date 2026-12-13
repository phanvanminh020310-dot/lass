"use client";

import type { DocTypeDef } from "@lass/meta";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Save } from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import {
  Button,
  ChildGrid,
  DataSkeleton,
  DocForm,
  ErrorState,
  PageHeader,
  type ChildGridColumn,
  type ChildGridRow,
  type LinkOption,
} from "@lass/ui";
import { ErpShell } from "@/components/erp-shell";
import { ApiClientError, apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

const INVOICE_ITEM_COLUMNS: readonly ChildGridColumn[] = [
  { key: "item_code", label: "Mã hàng" },
  { key: "qty", label: "Số lượng", mono: true, widthClass: "w-28" },
  { key: "rate", label: "Đơn giá", mono: true, widthClass: "w-32" },
];

export default function NewDocPage() {
  const params = useParams<{ doctype: string }>();
  const doctype = decodeURIComponent(params.doctype);
  const router = useRouter();
  const session = useSession();

  const [values, setValues] = useState<Record<string, unknown>>({});
  const [rows, setRows] = useState<ChildGridRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const metaQuery = useQuery({
    queryKey: ["meta", doctype, session.token],
    enabled: Boolean(session.token),
    queryFn: () => apiFetch<DocTypeDef>(`/api/v1/meta/${encodeURIComponent(doctype)}`),
  });

  const fetchLinkOptions = useCallback(
    async (targetDoctype: string, query: string): Promise<readonly LinkOption[]> => {
      const res = await apiFetch<LinkOption[]>(
        `/api/v1/links/${encodeURIComponent(targetDoctype)}?q=${encodeURIComponent(query)}`,
      );
      return res.data;
    },
    [],
  );

  const meta = metaQuery.data?.data;
  const hasItemsTable = meta?.fields.some((f) => f.fieldtype === "Table") ?? false;

  const handleSave = async () => {
    if (!meta) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const titleVal = String(values[meta.titleField] ?? values.title ?? `Mới - ${doctype}`);
      const companyId =
        typeof values.company === "string" && /^[0-9a-f-]{36}$/i.test(values.company)
          ? values.company
          : session.activeCompanyId || null;
      const siteId =
        typeof values.site === "string" && /^[0-9a-f-]{36}$/i.test(values.site)
          ? values.site
          : session.activeSiteId || null;

      const res = await apiFetch<{ id: string }>(`/api/v1/docs/${encodeURIComponent(doctype)}`, {
        method: "POST",
        headers: { "idempotency-key": `create-${doctype}-${Date.now()}` },
        body: JSON.stringify({
          title: titleVal,
          companyId,
          siteId,
          data: values,
          items: hasItemsTable ? rows : undefined,
        }),
      });
      toast.success(`Đã tạo bản nháp ${doctype}.`);
      router.push(`/docs/${encodeURIComponent(doctype)}/${res.data.id}`);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Không thể tạo chứng từ.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <ErpShell breadcrumbs={<span className="font-semibold">Tạo mới {doctype}</span>}>
      <PageHeader
        title={`Tạo mới ${doctype}`}
        actions={
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => router.push(`/docs/${encodeURIComponent(doctype)}`)}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Quay lại
            </Button>
            <Button
              type="button"
              size="sm"
              data-testid="new-doc-save-btn"
              disabled={saving || !meta}
              onClick={() => void handleSave()}
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? "Đang lưu..." : "Lưu nháp"}
            </Button>
          </>
        }
      />

      {metaQuery.isLoading ? (
        <DataSkeleton rows={6} />
      ) : metaQuery.isError || !meta ? (
        <div className="p-6">
          <ErrorState
            message={metaQuery.error?.message ?? "Không tải được metadata DocType."}
            onRetry={() => void metaQuery.refetch()}
          />
        </div>
      ) : (
        <div className="mx-auto w-full max-w-4xl space-y-5 p-6">
          {errorMsg ? (
            <div
              role="alert"
              className="rounded-[var(--radius-control)] border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-4 py-2.5 text-[13px] text-[var(--danger)]"
            >
              {errorMsg}
            </div>
          ) : null}

          <DocForm
            docType={meta}
            docstatus={0}
            values={values}
            onChange={(field, val) => setValues((prev) => ({ ...prev, [field]: val }))}
            fetchLinkOptions={fetchLinkOptions}
          />

          {hasItemsTable ? (
            <div className="space-y-2">
              <h2 className="text-[13px] font-semibold text-[var(--text)]">
                Chi tiết bảng con (dán trực tiếp từ Excel/Sheets)
              </h2>
              <ChildGrid columns={INVOICE_ITEM_COLUMNS} rows={rows} onChange={setRows} />
            </div>
          ) : null}
        </div>
      )}
    </ErpShell>
  );
}
