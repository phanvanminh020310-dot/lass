import { Layers } from "lucide-react";
import { EmptyState, StatusDot } from "@lass/ui";

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col bg-[var(--bg)]">
      <header className="flex h-[var(--topbar-height)] items-center justify-between border-b border-[var(--border)] bg-[var(--bg)] px-6">
        <div className="flex items-center gap-2.5">
          <span className="font-mono text-[12px] font-semibold tracking-tight text-[var(--accent)]">
            LASS
          </span>
          <span className="text-[13px] font-semibold tracking-[-0.01em] text-[var(--text)]">
            Không gian làm việc
          </span>
        </div>
        <StatusDot tone="draft" label="Nền tảng M0" />
      </header>
      <section className="mx-auto flex w-full max-w-2xl flex-1 items-center justify-center px-6 py-12">
        <EmptyState
          className="w-full"
          icon={<Layers className="h-5 w-5" />}
          title="Chưa có phân hệ nghiệp vụ nào được bật"
          description="Nền tảng giao diện chuẩn Linear đã sẵn sàng. Các phân hệ Kế toán, Kho, Mua/Bán và Tài sản sẽ xuất hiện từ M2."
        />
      </section>
    </main>
  );
}
