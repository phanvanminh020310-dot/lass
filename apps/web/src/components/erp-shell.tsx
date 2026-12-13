"use client";

import {
  BarChart3,
  BookOpen,
  Box,
  CreditCard,
  FileSpreadsheet,
  FileText,
  FolderTree,
  Inbox,
  LayoutDashboard,
  LogIn,
  LogOut,
  Package,
  Plus,
  ShoppingCart,
  Sparkles,
  Warehouse,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  AppShell,
  Button,
  CommandPalette,
  SelectInput,
  ShortcutHelp,
  useGlobalShortcuts,
  type CommandItem,
  type NavItem,
} from "@lass/ui";
import { useSession } from "@/lib/session";

export function ErpShell({
  breadcrumbs,
  children,
}: {
  breadcrumbs?: ReactNode;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useSession();
  const [cmdkOpen, setCmdkOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);

  const navItems: readonly NavItem[] = useMemo(
    () => [
      {
        id: "home",
        label: "Không gian làm việc",
        href: "/",
        icon: <LayoutDashboard className="h-4 w-4" />,
        group: "Tổng quan",
      },
      {
        id: "dashboard",
        label: "Dashboard điều hành",
        href: "/dashboard",
        icon: <BarChart3 className="h-4 w-4" />,
        group: "Tổng quan",
      },
      {
        id: "inbox",
        label: "Hộp thư duyệt",
        href: "/inbox",
        icon: <Inbox className="h-4 w-4" />,
        group: "Tổng quan",
      },
      {
        id: "sales-invoice",
        label: "Hóa đơn bán",
        href: "/docs/Sales%20Invoice",
        icon: <FileText className="h-4 w-4" />,
        group: "Nghiệp vụ",
      },
      {
        id: "item",
        label: "Hàng hóa",
        href: "/docs/Item",
        icon: <Package className="h-4 w-4" />,
        group: "Nghiệp vụ",
      },
      {
        id: "orders",
        label: "Đơn mua / bán",
        href: "/orders",
        icon: <ShoppingCart className="h-4 w-4" />,
        group: "Nghiệp vụ",
      },
      {
        id: "stock",
        label: "Kho & Định giá",
        href: "/stock",
        icon: <Warehouse className="h-4 w-4" />,
        group: "Nghiệp vụ",
      },
      {
        id: "assets-module",
        label: "Quản lý Tài sản",
        href: "/assets",
        icon: <Box className="h-4 w-4" />,
        group: "Nghiệp vụ",
      },
      {
        id: "asset",
        label: "Tài sản",
        href: "/docs/Asset",
        icon: <Box className="h-4 w-4" />,
        group: "Nghiệp vụ",
      },
      {
        id: "invoicing",
        label: "Hóa đơn & Thuế",
        href: "/invoicing",
        icon: <FileText className="h-4 w-4" />,
        group: "Kế toán",
      },
      {
        id: "payments",
        label: "Thanh toán & Tuổi nợ",
        href: "/payments",
        icon: <CreditCard className="h-4 w-4" />,
        group: "Kế toán",
      },
      {
        id: "coa",
        label: "Hệ thống tài khoản",
        href: "/accounting/coa",
        icon: <FolderTree className="h-4 w-4" />,
        group: "Kế toán",
      },
      {
        id: "je",
        label: "Bút toán tổng hợp",
        href: "/accounting/journal-entries",
        icon: <BookOpen className="h-4 w-4" />,
        group: "Kế toán",
      },
      {
        id: "gl-reports",
        label: "Sổ cái & Cân đối",
        href: "/accounting/reports",
        icon: <FileSpreadsheet className="h-4 w-4" />,
        group: "Kế toán",
      },
    ],
    [],
  );

  const commandItems: readonly CommandItem[] = useMemo(
    () => [
      {
        id: "go-asset",
        label: "Đi tới Tài sản (Asset)",
        group: "Điều hướng",
        shortcut: "G A",
        icon: <Box className="h-4 w-4" />,
        keywords: ["asset", "tai san"],
        onSelect: () => router.push("/docs/Asset"),
      },
      {
        id: "go-sinv",
        label: "Đi tới Hóa đơn bán (Sales Invoice)",
        group: "Điều hướng",
        shortcut: "G S",
        icon: <FileText className="h-4 w-4" />,
        keywords: ["sales invoice", "hoa don"],
        onSelect: () => router.push("/docs/Sales%20Invoice"),
      },
      {
        id: "go-item",
        label: "Đi tới Hàng hóa (Item)",
        group: "Điều hướng",
        shortcut: "G I",
        icon: <Package className="h-4 w-4" />,
        keywords: ["item", "hang hoa"],
        onSelect: () => router.push("/docs/Item"),
      },
      {
        id: "create-asset",
        label: "Tạo mới Tài sản",
        group: "Tạo mới",
        icon: <Plus className="h-4 w-4" />,
        keywords: ["tao", "create", "asset"],
        onSelect: () => router.push("/docs/Asset/new"),
      },
      {
        id: "create-sinv",
        label: "Tạo mới Hóa đơn bán",
        group: "Tạo mới",
        icon: <Plus className="h-4 w-4" />,
        keywords: ["tao", "create", "invoice"],
        onSelect: () => router.push("/docs/Sales%20Invoice/new"),
      },
      {
        id: "create-item",
        label: "Tạo mới Hàng hóa",
        group: "Tạo mới",
        icon: <Plus className="h-4 w-4" />,
        keywords: ["tao", "create", "item"],
        onSelect: () => router.push("/docs/Item/new"),
      },
      {
        id: "ask-ai",
        label: "Hỏi AI trợ lý nghiệp vụ",
        group: "AI Copilot",
        icon: <Sparkles className="h-4 w-4" />,
        keywords: ["ai", "copilot", "hoi"],
        onSelect: () => toast.info("AI Copilot chỉ đọc/soạn sẽ kích hoạt ở M10-T04."),
      },
    ],
    [router],
  );

  useGlobalShortcuts(
    useMemo(
      () => ({
        onCommandPalette: () => setCmdkOpen((v) => !v),
        onShortcutHelp: () => setHelpOpen((v) => !v),
        onGoTo: (code) => {
          if (code === "a") router.push("/docs/Asset");
          else if (code === "s") router.push("/docs/Sales%20Invoice");
          else if (code === "i") router.push("/docs/Item");
          else if (code === "t") router.push("/inbox");
        },
        onCreate: () => {
          if (pathname.startsWith("/docs/")) {
            const segment = pathname.split("/")[2];
            if (segment) router.push(`/docs/${segment}/new`);
          } else {
            router.push("/docs/Asset/new");
          }
        },
      }),
      [pathname, router],
    ),
  );

  const workspaceSwitcher = session.user ? (
    <div className="space-y-1.5">
      <SelectInput
        data-testid="company-switcher"
        aria-label="Chọn Công ty"
        value={session.activeCompanyId}
        onChange={(e) => session.setActiveCompanyId(e.target.value)}
        className="h-7 text-[12px]"
      >
        <option value="">Tất cả Công ty</option>
        {session.companies.map((c) => (
          <option key={c.id} value={c.id}>
            {c.code} — {c.name}
          </option>
        ))}
      </SelectInput>
      <SelectInput
        data-testid="site-switcher"
        aria-label="Chọn Chi nhánh"
        value={session.activeSiteId}
        onChange={(e) => session.setActiveSiteId(e.target.value)}
        className="h-7 text-[12px]"
      >
        <option value="">Tất cả Chi nhánh</option>
        {session.sites.map((s) => (
          <option key={s.id} value={s.id}>
            {s.code} — {s.name}
          </option>
        ))}
      </SelectInput>
    </div>
  ) : null;

  const topbarRight = session.user ? (
    <div className="flex items-center gap-2">
      <span
        data-testid="topbar-user"
        className="hidden text-[12px] text-[var(--text-muted)] md:inline"
      >
        {session.user.fullName} ({session.user.role})
      </span>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        data-testid="logout-btn"
        onClick={() => {
          session.logout();
          router.push("/login");
        }}
      >
        <LogOut className="h-3.5 w-3.5" />
        Đăng xuất
      </Button>
    </div>
  ) : (
    <Button
      type="button"
      variant="secondary"
      size="sm"
      data-testid="topbar-login-btn"
      onClick={() => router.push("/login")}
    >
      <LogIn className="h-3.5 w-3.5" />
      Đăng nhập
    </Button>
  );

  return (
    <>
      <AppShell
        workspaceName="Lass ERP"
        activeHref={pathname}
        navItems={navItems}
        onNavigate={(href) => router.push(href)}
        onOpenCommandPalette={() => setCmdkOpen(true)}
        onOpenShortcutHelp={() => setHelpOpen(true)}
        workspaceSwitcher={workspaceSwitcher}
        topbarRight={topbarRight}
        breadcrumbs={
          breadcrumbs ?? (
            <span className="font-semibold tracking-[-0.01em] text-[var(--text)]">
              Không gian làm việc
            </span>
          )
        }
      >
        {children}
      </AppShell>

      <CommandPalette open={cmdkOpen} onOpenChange={setCmdkOpen} items={commandItems} />
      <ShortcutHelp open={helpOpen} onOpenChange={setHelpOpen} />
    </>
  );
}
