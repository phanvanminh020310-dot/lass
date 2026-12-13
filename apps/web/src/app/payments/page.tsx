"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CreditCard, Plus } from "lucide-react";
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
  SelectInput,
  StatusDot,
} from "@lass/ui";
import { ErpShell } from "@/components/erp-shell";
import { ApiClientError, apiFetch } from "@/lib/api";
import { useSession } from "@/lib/session";

interface PaymentRow {
  readonly id: string;
  readonly name: string;
  readonly paymentType: string;
  readonly partyName: string;
  readonly postingDate: string;
  readonly paidAmount: string;
  readonly allocatedAmount: string;
  readonly unallocatedAmount: string;
  readonly docstatus: number;
}

interface AgingReport {
  readonly buckets: Record<"0-30" | "31-60" | "61-90" | "90+", string>;
  readonly totalOutstanding: string;
  readonly invoices: ReadonlyArray<{
    readonly invoiceId: string;
    readonly invoiceName: string;
    readonly partyName: string;
    readonly dueDate: string;
    readonly outstanding: string;
    readonly bucket: string;
  }>;
}

export default function PaymentsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useSession();

  const [paymentType, setPaymentType] = useState<"RECEIVE" | "PAY">("RECEIVE");
  const [partyName, setPartyName] = useState("Khách hàng T-PAY-1");
  const postingDate = "2026-06-15";
  const [paidAmount, setPaidAmount] = useState("250.00");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const paymentsQuery = useQuery({
    queryKey: ["payments-list", session.token],
    enabled: Boolean(session.token),
    queryFn: () => apiFetch<PaymentRow[]>("/api/v1/payments"),
  });

  const agingQuery = useQuery({
    queryKey: ["payments-aging", paymentType, session.token],
    enabled: Boolean(session.token),
    queryFn: () =>
      apiFetch<AgingReport>(
        `/api/v1/payments/aging?partyType=${paymentType === "RECEIVE" ? "Customer" : "Supplier"}&asOfDate=2026-06-30`,
      ),
  });

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    try {
      await apiFetch("/api/v1/payments", {
        method: "POST",
        body: JSON.stringify({
          companyId: session.activeCompanyId || undefined,
          paymentType,
          partyName,
          postingDate,
          paidAmount,
        }),
      });
      toast.success("Đã ghi nhận thanh toán và phân bổ tự động theo due_date.");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["payments-list"] }),
        queryClient.invalidateQueries({ queryKey: ["payments-aging"] }),
      ]);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Thanh toán thất bại.");
    } finally {
      setBusy(false);
    }
  };

  const payments = paymentsQuery.data?.data ?? [];
  const aging = agingQuery.data?.data;

  return (
    <ErpShell breadcrumbs={<span className="font-semibold">Thanh toán & Tuổi nợ (AR/AP)</span>}>
      <PageHeader
        title="Thanh toán & Phân bổ công nợ"
        subtitle="Phân bổ tự động theo hạn thanh toán (due_date tăng dần), ghi sổ cái GL & PLE cùng transaction."
      />

      {!session.token ? (
        <div className="p-6">
          <ErrorState
            title="Cần đăng nhập"
            message="Vui lòng đăng nhập để ghi nhận thanh toán."
            onRetry={() => router.push("/login")}
          />
        </div>
      ) : (
        <div className="space-y-6 p-6">
          {aging ? (
            <div data-testid="aging-buckets" className="grid grid-cols-2 gap-3 md:grid-cols-5">
              {(["0-30", "31-60", "61-90", "90+"] as const).map((bucket) => (
                <div
                  key={bucket}
                  className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg)] p-3"
                >
                  <div className="text-[11px] font-medium text-[var(--text-muted)]">
                    Quá hạn {bucket} ngày
                  </div>
                  <div className="mt-1 font-mono text-[15px] font-semibold text-[var(--text)]">
                    {aging.buckets[bucket]}
                  </div>
                </div>
              ))}
              <div className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--accent-soft)] p-3">
                <div className="text-[11px] font-medium text-[var(--accent)]">Tổng công nợ mở</div>
                <div
                  data-testid="aging-total"
                  className="mt-1 font-mono text-[15px] font-semibold text-[var(--accent)]"
                >
                  {aging.totalOutstanding}
                </div>
              </div>
            </div>
          ) : null}

          <form
            onSubmit={(e) => void handleCreate(e)}
            className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4"
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
              <div>
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
                  Loại thanh toán
                </label>
                <SelectInput
                  value={paymentType}
                  onChange={(e) => setPaymentType(e.target.value as "RECEIVE" | "PAY")}
                >
                  <option value="RECEIVE">Thu tiền khách hàng</option>
                  <option value="PAY">Chi trả nhà cung cấp</option>
                </SelectInput>
              </div>
              <div className="md:col-span-2">
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">Đối tác</label>
                <Input
                  data-testid="pay-party-input"
                  value={partyName}
                  onChange={(e) => setPartyName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1 block text-[12px] text-[var(--text-muted)]">Số tiền</label>
                <Input
                  data-testid="pay-amount-input"
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                  className="font-mono"
                  required
                />
              </div>
              <div className="flex items-end">
                <Button
                  type="submit"
                  size="sm"
                  data-testid="pay-submit-btn"
                  disabled={busy}
                  className="w-full"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thu & Phân bổ
                </Button>
              </div>
            </div>
            {errorMsg ? (
              <p role="alert" className="mt-2 text-[12px] text-[var(--danger)]">
                {errorMsg}
              </p>
            ) : null}
          </form>

          {paymentsQuery.isLoading ? (
            <DataSkeleton rows={4} />
          ) : payments.length === 0 ? (
            <EmptyState
              icon={<CreditCard className="h-5 w-5" />}
              title="Chưa có chứng từ thanh toán"
              description="Ghi nhận phiếu thu/chi phía trên để tự động phân bổ vào hóa đơn đến hạn."
            />
          ) : (
            <ul className="divide-y divide-[var(--border)] rounded-[var(--radius-card)] border border-[var(--border)]">
              {payments.map((pe) => (
                <li
                  key={pe.id}
                  data-testid="payment-row"
                  className="flex items-center justify-between gap-4 px-4 py-2.5 hover:bg-[var(--surface-subtle)]"
                >
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-[12px] text-[var(--text-muted)]">
                      {pe.name}
                    </span>
                    <span className="font-medium text-[var(--text)]">{pe.partyName}</span>
                    <StatusDot
                      tone={
                        pe.docstatus === 1
                          ? "submitted"
                          : pe.docstatus === 2
                            ? "cancelled"
                            : "draft"
                      }
                    />
                  </div>
                  <div className="flex items-center gap-4 font-mono text-[12px]">
                    <span>Số tiền: {pe.paidAmount}</span>
                    <span className="text-[var(--success)]">Đã phân bổ: {pe.allocatedAmount}</span>
                    <span className="text-[var(--text-muted)]">
                      Tạm ứng: {pe.unallocatedAmount}
                    </span>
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
