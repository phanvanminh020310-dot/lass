"use client";

import { LogIn } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button, Input } from "@lass/ui";
import { ApiClientError } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function LoginPage() {
  const router = useRouter();
  const session = useSession();
  const [email, setEmail] = useState("admin@lass.local");
  const [tenantSlug, setTenantSlug] = useState("lass-demo");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await session.login(email, tenantSlug);
      toast.success("Đăng nhập thành công.");
      router.push("/docs/Asset");
    } catch (err) {
      const msg =
        err instanceof ApiClientError ? err.message : "Đăng nhập thất bại. Vui lòng thử lại.";
      setError(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--surface-subtle)] p-6">
      <div className="w-full max-w-sm rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg)] p-6 shadow-[var(--shadow-popover)]">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent)] font-mono text-[12px] font-semibold text-white">
            L
          </span>
          <div>
            <h1 className="text-[16px] font-semibold tracking-[-0.01em] text-[var(--text)]">
              Đăng nhập Lass ERP
            </h1>
            <p className="text-[12px] text-[var(--text-muted)]">
              Hệ điều hành doanh nghiệp đa tenant
            </p>
          </div>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="mt-5 space-y-3.5">
          <div>
            <label
              htmlFor="login-tenant"
              className="mb-1 block text-[12px] font-medium text-[var(--text-muted)]"
            >
              Không gian làm việc (Tenant)
            </label>
            <Input
              id="login-tenant"
              data-testid="login-tenant-input"
              value={tenantSlug}
              onChange={(e) => setTenantSlug(e.target.value)}
              required
            />
          </div>

          <div>
            <label
              htmlFor="login-email"
              className="mb-1 block text-[12px] font-medium text-[var(--text-muted)]"
            >
              Email đăng nhập
            </label>
            <Input
              id="login-email"
              type="email"
              data-testid="login-email-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="admin@lass.local"
              required
            />
          </div>

          {error ? (
            <p
              role="alert"
              data-testid="login-error"
              className="rounded-[var(--radius-control)] border border-[var(--danger)]/30 bg-[var(--danger)]/10 px-3 py-2 text-[12px] text-[var(--danger)]"
            >
              {error}
            </p>
          ) : null}

          <Button type="submit" data-testid="login-submit-btn" disabled={busy} className="w-full">
            <LogIn className="h-3.5 w-3.5" />
            {busy ? "Đang xác thực..." : "Đăng nhập"}
          </Button>
        </form>

        <div className="mt-4 border-t border-[var(--border)] pt-3 text-[11px] text-[var(--text-muted)]">
          Tài khoản seed dev: <span className="font-mono">admin@lass.local</span>,{" "}
          <span className="font-mono">kinhdoanh@lass.local</span>,{" "}
          <span className="font-mono">taisan@lass.local</span>
        </div>
      </div>
    </main>
  );
}
