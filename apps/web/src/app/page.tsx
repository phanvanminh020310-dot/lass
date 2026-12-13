"use client";

import { ArrowRight, Box, FileText, Layers, LogIn, Package } from "lucide-react";
import { useRouter } from "next/navigation";
import { Button, EmptyState, PageHeader, StatusDot } from "@lass/ui";
import { ErpShell } from "@/components/erp-shell";
import { useSession } from "@/lib/session";

const WORKSPACE_MODULES = [
  {
    doctype: "Asset",
    title: "Tài sản",
    description: "Quản lý danh mục, ghi nhận và vòng đời tài sản theo chi nhánh.",
    icon: <Box className="h-4 w-4 text-[var(--accent)]" />,
    shortcut: "G A",
  },
  {
    doctype: "Sales Invoice",
    title: "Hóa đơn bán",
    description: "Chứng từ bán hàng có bảng con chi tiết, tổng server và vòng đời ghi sổ.",
    icon: <FileText className="h-4 w-4 text-[var(--accent)]" />,
    shortcut: "G S",
  },
  {
    doctype: "Item",
    title: "Hàng hóa",
    description: "Danh mục hàng hóa, đơn vị tính và phương pháp tính giá tồn kho.",
    icon: <Package className="h-4 w-4 text-[var(--accent)]" />,
    shortcut: "G I",
  },
] as const;

export default function HomePage() {
  const router = useRouter();
  const session = useSession();

  return (
    <ErpShell>
      <PageHeader
        title="Không gian làm việc"
        subtitle="Giao diện ERP đa tenant chuẩn Linear — điều hướng nhanh bằng ⌘K hoặc phím tắt."
        meta={
          <StatusDot
            tone={session.user ? "submitted" : "draft"}
            label={session.user ? "Đã kết nối" : "Chưa đăng nhập"}
          />
        }
      />

      <div className="mx-auto w-full max-w-4xl space-y-6 p-6">
        {!session.user ? (
          <EmptyState
            icon={<Layers className="h-5 w-5" />}
            title="Đăng nhập để truy cập dữ liệu doanh nghiệp"
            description="Chọn tài khoản vai trò trong tenant để xem chứng từ, lọc theo chi nhánh và thao tác ghi sổ."
            action={
              <Button type="button" size="sm" onClick={() => router.push("/login")}>
                <LogIn className="h-3.5 w-3.5" />
                Đăng nhập ngay
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {WORKSPACE_MODULES.map((mod) => (
              <div
                key={mod.doctype}
                className="flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg)] p-4 transition-colors duration-100 hover:bg-[var(--surface-subtle)]"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent-soft)]">
                      {mod.icon}
                    </span>
                    <kbd className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                      {mod.shortcut}
                    </kbd>
                  </div>
                  <h2 className="mt-3 text-[15px] font-semibold tracking-[-0.01em] text-[var(--text)]">
                    {mod.title}
                  </h2>
                  <p className="mt-1 text-[12px] text-[var(--text-muted)]">{mod.description}</p>
                </div>
                <div className="mt-4">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="w-full justify-between"
                    onClick={() => router.push(`/docs/${encodeURIComponent(mod.doctype)}`)}
                  >
                    <span>Mở danh sách</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </ErpShell>
  );
}
