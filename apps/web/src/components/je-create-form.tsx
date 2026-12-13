"use client";

import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button, Input, SelectInput } from "@lass/ui";
import { ApiClientError, apiFetch } from "@/lib/api";

export interface AccountOption {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly isGroup: boolean;
}

export function JeCreateForm({
  companyId,
  leafAccounts,
  onCreated,
}: {
  companyId: string;
  leafAccounts: readonly AccountOption[];
  onCreated: () => Promise<void>;
}) {
  const [title, setTitle] = useState("");
  const [postingDate, setPostingDate] = useState("2026-06-15");
  const [debitAccountId, setDebitAccountId] = useState("");
  const [creditAccountId, setCreditAccountId] = useState("");
  const [amount, setAmount] = useState("3500000.00");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBusy(true);
    try {
      await apiFetch("/api/v1/accounting/journal-entries", {
        method: "POST",
        body: JSON.stringify({
          companyId: companyId || undefined,
          postingDate,
          title,
          lines: [
            { accountId: debitAccountId, debit: amount },
            { accountId: creditAccountId, credit: amount },
          ],
        }),
      });
      toast.success("Đã tạo bút toán nháp.");
      setTitle("");
      await onCreated();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : "Tạo bút toán thất bại.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => void handleCreate(e)}
      className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface-subtle)] p-4"
    >
      <div className="grid grid-cols-1 gap-3 md:grid-cols-5">
        <div className="md:col-span-2">
          <label className="mb-1 block text-[12px] text-[var(--text-muted)]">Diễn giải</label>
          <Input
            data-testid="je-title-input"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="VD: Thanh toán chi phí văn phòng"
            required
          />
        </div>
        <div>
          <label className="mb-1 block text-[12px] text-[var(--text-muted)]">Ngày hạch toán</label>
          <Input
            type="date"
            data-testid="je-date-input"
            value={postingDate}
            onChange={(e) => setPostingDate(e.target.value)}
            required
          />
        </div>
        <div>
          <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
            Số tiền (Nợ = Có)
          </label>
          <Input
            data-testid="je-amount-input"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="font-mono"
            required
          />
        </div>
        <div className="flex items-end">
          <Button
            type="submit"
            size="sm"
            data-testid="je-create-btn"
            disabled={busy || !debitAccountId || !creditAccountId}
            className="w-full"
          >
            <Plus className="h-3.5 w-3.5" />
            Tạo JE nháp
          </Button>
        </div>
        <div className="md:col-span-2">
          <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
            Tài khoản Nợ (Dr)
          </label>
          <SelectInput
            data-testid="je-debit-account"
            value={debitAccountId}
            onChange={(e) => setDebitAccountId(e.target.value)}
            required
          >
            <option value="">-- Chọn TK Nợ --</option>
            {leafAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} — {a.name}
              </option>
            ))}
          </SelectInput>
        </div>
        <div className="md:col-span-2">
          <label className="mb-1 block text-[12px] text-[var(--text-muted)]">
            Tài khoản Có (Cr)
          </label>
          <SelectInput
            data-testid="je-credit-account"
            value={creditAccountId}
            onChange={(e) => setCreditAccountId(e.target.value)}
            required
          >
            <option value="">-- Chọn TK Có --</option>
            {leafAccounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.code} — {a.name}
              </option>
            ))}
          </SelectInput>
        </div>
      </div>

      {errorMsg ? (
        <p role="alert" className="mt-3 text-[12px] text-[var(--danger)]">
          {errorMsg}
        </p>
      ) : null}
    </form>
  );
}
