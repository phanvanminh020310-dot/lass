"use client";

import { ChevronLeft, ChevronRight, Command, HelpCircle, Pin, PinOff } from "lucide-react";
import type { ReactNode } from "react";
import { useState } from "react";
import { cn } from "../lib/utils.js";
import { Button } from "./button.js";
import { PageFade } from "./motion.js";

export interface NavItem {
  readonly id: string;
  readonly label: string;
  readonly href: string;
  readonly icon: ReactNode;
  readonly badge?: number;
  readonly group: string;
}

export interface AppShellProps {
  workspaceName: string;
  activeHref: string;
  navItems: readonly NavItem[];
  onNavigate: (href: string) => void;
  onOpenCommandPalette: () => void;
  onOpenShortcutHelp: () => void;
  workspaceSwitcher?: ReactNode;
  topbarRight?: ReactNode;
  breadcrumbs?: ReactNode;
  children: ReactNode;
}

export function AppShell({
  workspaceName,
  activeHref,
  navItems,
  onNavigate,
  onOpenCommandPalette,
  onOpenShortcutHelp,
  workspaceSwitcher,
  topbarRight,
  breadcrumbs,
  children,
}: AppShellProps) {
  const [collapsed, setCollapsed] = useState(false);
  const [pinnedGroups, setPinnedGroups] = useState<Record<string, boolean>>({});

  const groups = Array.from(new Set(navItems.map((i) => i.group)));

  const toggleGroupPin = (group: string) => {
    setPinnedGroups((prev) => ({ ...prev, [group]: !(prev[group] ?? true) }));
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      <aside
        data-testid="app-sidebar"
        data-collapsed={collapsed ? "true" : "false"}
        style={{
          width: collapsed ? "var(--sidebar-width-collapsed)" : "var(--sidebar-width)",
        }}
        className="flex shrink-0 flex-col border-r border-[var(--border)] bg-[var(--sidebar)] transition-[width] duration-150"
      >
        <div className="flex h-[var(--topbar-height)] items-center justify-between border-b border-[var(--border)] px-3">
          {!collapsed ? (
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent)] font-mono text-[11px] font-semibold text-white">
                L
              </span>
              <span className="truncate text-[13px] font-semibold tracking-[-0.01em]">
                {workspaceName}
              </span>
            </div>
          ) : (
            <span className="mx-auto flex h-6 w-6 items-center justify-center rounded-[var(--radius-control)] bg-[var(--accent)] font-mono text-[11px] font-semibold text-white">
              L
            </span>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            data-testid="sidebar-toggle"
            aria-label={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
            className="h-7 w-7 text-[var(--text-muted)]"
            onClick={() => setCollapsed((c) => !c)}
          >
            {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </Button>
        </div>

        {!collapsed && workspaceSwitcher ? (
          <div className="border-b border-[var(--border)] px-2.5 py-2">{workspaceSwitcher}</div>
        ) : null}

        <nav aria-label="Điều hướng chính" className="flex-1 overflow-y-auto px-2 py-2.5">
          {groups.map((group) => {
            const isExpanded = pinnedGroups[group] ?? true;
            const groupItems = navItems.filter((item) => item.group === group);
            return (
              <div key={group} className="mb-3">
                {!collapsed ? (
                  <div className="mb-1 flex items-center justify-between px-2">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                      {group}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={isExpanded ? `Ẩn nhóm ${group}` : `Ghim nhóm ${group}`}
                      className="h-5 w-5 text-[var(--text-muted)]"
                      onClick={() => toggleGroupPin(group)}
                    >
                      {isExpanded ? <Pin className="h-3 w-3" /> : <PinOff className="h-3 w-3" />}
                    </Button>
                  </div>
                ) : null}

                {isExpanded || collapsed ? (
                  <ul className="space-y-0.5">
                    {groupItems.map((item) => {
                      const active =
                        activeHref === item.href || activeHref.startsWith(`${item.href}/`);
                      return (
                        <li key={item.id}>
                          <Button
                            type="button"
                            variant="ghost"
                            onClick={() => onNavigate(item.href)}
                            title={collapsed ? item.label : undefined}
                            className={cn(
                              "h-8 w-full justify-start gap-2 px-2 text-[13px] font-medium",
                              collapsed && "justify-center px-0",
                              active
                                ? "bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent-soft)]"
                                : "text-[var(--text)] hover:bg-[var(--border)]/60",
                            )}
                          >
                            <span className="shrink-0">{item.icon}</span>
                            {!collapsed ? (
                              <>
                                <span className="flex-1 truncate text-left">{item.label}</span>
                                {item.badge !== undefined && item.badge > 0 ? (
                                  <span className="rounded bg-[var(--border)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                                    {item.badge}
                                  </span>
                                ) : null}
                              </>
                            ) : null}
                          </Button>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </div>
            );
          })}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header
          data-testid="app-topbar"
          className="flex h-[var(--topbar-height)] shrink-0 items-center justify-between border-b border-[var(--border)] bg-[var(--bg)] px-4"
        >
          <div className="flex min-w-0 items-center gap-2 text-[13px]">{breadcrumbs}</div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="cmdk-trigger"
              onClick={onOpenCommandPalette}
              className="gap-2 text-[var(--text-muted)]"
            >
              <Command className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Tìm nhanh...</span>
              <kbd className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-1 font-mono text-[11px]">
                ⌘K
              </kbd>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Bảng phím tắt"
              onClick={onOpenShortcutHelp}
              className="h-8 w-8 text-[var(--text-muted)]"
            >
              <HelpCircle className="h-4 w-4" />
            </Button>
            {topbarRight}
          </div>
        </header>

        <main className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          <PageFade key={activeHref}>{children}</PageFade>
        </main>
      </div>
    </div>
  );
}
