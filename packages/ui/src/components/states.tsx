import { AlertCircle, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../lib/utils.js";
import { Button } from "./button.js";

export interface PageHeaderProps {
  title: string;
  subtitle?: string;
  meta?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({ title, subtitle, meta, actions, className }: PageHeaderProps) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg)] px-6 py-3",
        className,
      )}
    >
      <div className="min-w-0">
        <div className="flex items-center gap-2.5">
          <h1 className="truncate text-[16px] font-semibold tracking-[-0.01em] text-[var(--text)]">
            {title}
          </h1>
          {meta}
        </div>
        {subtitle ? (
          <p className="mt-0.5 text-[12px] text-[var(--text-muted)]">{subtitle}</p>
        ) : null}
      </div>
      {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export interface ErrorStateProps {
  title?: string;
  message: string;
  onRetry?: () => void;
  className?: string;
}

export function ErrorState({
  title = "Không thể tải dữ liệu",
  message,
  onRetry,
  className,
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-center justify-center rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--surface-subtle)] px-6 py-10 text-center",
        className,
      )}
    >
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg)] text-[var(--danger)]">
        <AlertCircle className="h-5 w-5" />
      </div>
      <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--text)]">{title}</h2>
      <p className="mt-1 max-w-md text-[13px] text-[var(--text-muted)]">{message}</p>
      {onRetry ? (
        <Button variant="secondary" size="sm" className="mt-4" onClick={onRetry}>
          <RotateCcw className="h-3.5 w-3.5" />
          Thử lại
        </Button>
      ) : null}
    </div>
  );
}

export function DataSkeleton({ rows = 6, className }: { rows?: number; className?: string }) {
  return (
    <div
      data-testid="data-skeleton"
      aria-busy="true"
      className={cn("divide-y divide-[var(--border)]", className)}
    >
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex h-[var(--row-height)] items-center gap-4 px-6">
          <div className="h-3 w-24 animate-pulse rounded bg-[var(--border)]" />
          <div className="h-3 flex-1 animate-pulse rounded bg-[var(--border)]" />
          <div className="h-3 w-20 animate-pulse rounded bg-[var(--border)]" />
        </div>
      ))}
    </div>
  );
}
