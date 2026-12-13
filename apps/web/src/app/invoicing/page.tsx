"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, FileText, Plus, Receipt } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import {
  Button,
  DataSkeleton,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  SelectInput,
  StatusDot,
} from "@lass/ui";
import { ErpShell } from "@/components/erp-shell";
import { ApiClientError, apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

interface InvoiceRow {
  readonly id: string;
  readonly name: string;
  readonly invoiceType: "SALES" | "PURCHASE";
  readonly partyName: string;
  readonly postingDate: string;
  readonly netTotal: string;
  readonly totalTaxes: string;
  readonly grandTotal: string;
  readonly outstandingAmount: string;
  readonly docstatus: number;
}

interface TaxPreview {
  readonly netTotal: string;
  readonly totalTaxes: string;
  readonly grandTotal: string;
}

export default function InvoicingPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useSession();

  const [invoiceType, setInvoiceType] = useState<"SALES" | "PURCHASE">("SALES");
  const [partyName, setPartyName] = useState("Công ty TNHH Minh Khang");
  const [postingDate, setPostingDate] = useState("2026-06-15");
  const dueDate = postingDate;
  const [lines, setLines] = useState([
    { itemCode: "SKU-001", qty: "2", rate: "100.00" },
    { itemCode: "SKU-002", qty: "1", rate: "50.50" },
  ]);
  const [vatRate, setVatRate] = useState("10");
  const [preview, setPreview] = useState<TaxPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const listQuery = useQuery({
    queryKey: ["commercial-invoices", invoiceType, session.token],
    enabled: Boolean(session.token),
    queryFn: () => apiFetch<InvoiceRow[]>(`/api/v1/invoicing/invoices?type=${invoiceType}`),
  });

  // Always compute taxes on SERVER (P1: frontend NEVER computes money/tax!)
  useEffect(() => {
    if (!session.token) return;
    const valid = lines.every(
      (l) => l.itemCode.trim() && /^\d+(\.\d+)?$/.test(l.qty) && /^\d+(\.\d+)?$/.test(l.rate),
    );
    if (!valid) return;
    apiFetch<TaxPreview>("/api/v1/invoicing/preview-tax", {
      method: "POST",
      body: JSON.stringify({
        items: lines,
        taxes: [{ idx: 1, chargeType: "ON_NET_TOTAL", rate: vatRate }],
      }),
    })
      .then((res) => setPreview(res.data))
      .catch(() => setPreview(null));
  }, [lines, vatRate, session.token]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      await apiFetch("/api/v1/invoicing/invoices", {
        method: "POST",
        body: JSON.stringify({
          companyId: session.activeCompanyId || undefined,
          invoiceType,
          partyName,
          postingDate,
          dueDate,
          items: lines,
          taxes: [{ idx: 1, chargeType: "ON_NET_TOTAL", rate: vatRate }],
        }),
      });
      toast.success("Đã tạo hóa đơn nháp.");
      await queryClient.invalidateQueries({ queryKey: ["commercial-invoices"] });
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Tạo hóa đơn thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitInvoice = async (id: string) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      await apiFetch(`/api/v1/invoicing/invoices/${id}/submit`, { method: "POST" });
      toast.success("Đã ghi sổ hóa đơn vào sổ cái GL.");
      await queryClient.invalidateQueries({ queryKey: ["commercial-invoices"] });
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Ghi sổ hóa đơn thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const rows = listQuery.data?.data ?? [];

  return (
    <ErpShell breadcrumbs={<span className="font-semibold">Hóa đơn bán / mua & Thuế</span>}>
      <PageHeader
        title={
          invoiceType === "SALES"
            ? "Hóa đơn bán hàng (Sales Invoice)"
            : "Hóa đơn mua hàng (Purchase Invoice)"
        }
        subtitle="Mọi phép tính tiền và thuế được tính trên backend (ROUND_HALF_UP)."
        actions={
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={invoiceType === "SALES" ? "default" : "secondary"}
              onClick={() => setInvoiceType("SALES")}
            >
              Hóa đơn bán
            </Button>
            <Button
              type="button"
              size="sm"
              variant={invoiceType === "PURCHASE" ? "default" : "secondary"}
              onClick={() => setInvoiceType("PURCHASE")}
            >
              Hóa đơn mua
            </Button>
          </div>
        }
      />

      {!session.token ? (
        <div className="p-6">
          <ErrorState
            title="Cần đăng nhập"
            message="Vui lòng đăng nhập để tạo và ghi sổ hóa đơn."
            onRetry={() => router.push("/login")}
          />
        </div>
      ) : (
        <div className="space-y-6 p-6">
          <form
            onSubmit={(e) => void handleCreate(e)}
            className="space-y-4 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4"
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
              <div className="md:col-span-2">
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                  {invoiceType === "SALES" ? "Khách hàng" : "Nhà cung cấp"}
                </label>
                <Input
                  data-testid="inv-party-input"
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                  Ngày hạch toán
                </label>
                <Input
                  type="date"
                  value={postingDate}
                  onChange={(e) => setPostingDate(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                  Thuế GTGT (%)
                </label>
                <SelectInput value={vatRate} onChange={(e) => setVatRate(e.target.value)}>
                  <option value="0">0%</option>
                  <option value="8">8%</option>
                  <option value="10">10%</option>
                </SelectInput>
              </div>
            </div>

            <div className="space-y-2">
              {lines.map((line, idx) => (
                <div key={idx} className="grid grid-cols-3 gap-2">
                  <Input
                    value={line.itemCode}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, itemCode: e.target.value } : l)),
                      )
                    }
                    placeholder="Mã hàng"
                  />
                  <Input
                    value={line.qty}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, qty: e.target.value } : l)),
                      )
                    }
                    className="font-mono"
                    placeholder="Số lượng"
                  />
                  <Input
                    value={line.rate}
                    onChange={(e) =>
                      setLines((prev) =>
                        prev.map((l, i) => (i === idx ? { ...l, rate: e.target.value } : l)),
                      )
                    }
                    className="font-mono"
                    placeholder="Đơn giá"
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
              <div
                data-testid="inv-server-preview"
                className="flex flex-wrap items-center gap-4 font-mono text-[12px]"
              >
                <span className="text-[var(--text-muted)]">
                  Tiền hàng:{" "}
                  <strong className="text-[var(--text)]">{preview?.netTotal ?? "—"}</strong>
                </span>
                <span className="text-[var(--text-muted)]">
                  Thuế (server):{" "}
                  <strong className="text-[var(--text)]">{preview?.totalTaxes ?? "—"}</strong>
                </span>
                <span className="text-[var(--text-muted)]">
                  Tổng thanh toán:{" "}
                  <strong className="text-[var(--accent)]">{preview?.grandTotal ?? "—"}</strong>
                </span>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    setLines((prev) => [
                      ...prev,
                      { itemCode: `SKU-00${prev.length + 1}`, qty: "1", rate: "100.00" },
                    ])
                  }
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm dòng
                </Button>
                <Button type="submit" size="sm" data-testid="inv-create-btn" disabled={busy}>
                  <Receipt className="h-3.5 w-3.5" />
                  Tạo hóa đơn
                </Button>
              </div>
            </div>

            {errorMsg ? (
              <p role="alert" className="text-[12px] text-[var(--danger)]">
                {errorMsg}
              </p>
            ) : null}
          </form>

          {listQuery.isLoading ? (
            <DataSkeleton rows={4} />
          ) : rows.length === 0 ? (
            <EmptyState
              icon={<FileText className="h-5 w-5" />}
              title="Chưa có hóa đơn nào"
              description="Tạo hóa đơn đầu tiên ở biểu mẫu phía trên để tự động tính thuế và ghi sổ GL."
            />
          ) : (
            <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-card)] border border-[var(--border)]">
              {rows.map((inv) => (
                <li
                  key={inv.id}
                  data-testid="inv-row"
                  className="flex items-center justify-between gap-4 px-4 py-2.5 hover:bg-[var(--surface-subtle)]"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-[12px] text-[var(--text-muted)]">
                      {inv.name}
                    </span>
                    <span className="font-medium text-[var(--text)]">{inv.partyName}</span>
                    <StatusDot
                      tone={
                        inv.docstatus === 1
                          ? "submitted"
                          : inv.docstatus === 2
                            ? "cancelled"
                            : "draft"
                      }
                    />
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="font-mono text-[12px] font-semibold text-[var(--text)]">
                      {inv.grandTotal}
                    </span>
                    {inv.docstatus === 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        data-testid="inv-submit-btn"
                        disabled={busy}
                        onClick={() => void handleSubmitInvoice(inv.id)}
                      >
                        <Check className="h-3.5 w-3.5" />
                        Ghi sổ
                      </Button>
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
