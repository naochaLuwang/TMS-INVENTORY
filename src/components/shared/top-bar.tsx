"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Bell, Search } from "lucide-react";
import { CommandPalette } from "./command-palette";
import { BrandLockup } from "./brand";
import { ManagerUnlockControl } from "./manager-unlock-control";
import { ThemeToggle } from "./theme-toggle";
import type { Capability } from "@/lib/auth/viewer";

export function TopBar({
  accountLabel,
  accountSlot,
  permissions,
  managerElevation = { active: false, expiresAt: null },
  unreadNotifications = 0,
  posKiosk = false,
}: {
  accountLabel: string;
  accountSlot: ReactNode;
  permissions: Capability[];
  managerElevation?: { active: boolean; expiresAt: string | null };
  unreadNotifications?: number;
  posKiosk?: boolean;
}) {
  const alreadyHasManagerAccess =
    permissions.includes("admin.roles") ||
    (permissions.includes("pos.void") &&
      permissions.includes("inventory.adjust.approve"));
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <>
      <header className="border-border bg-surface/85 sticky top-0 z-20 border-b pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="flex h-14 items-center gap-3 px-4 sm:px-6">
          <Link
            href="/dashboard"
            className="text-[13px] font-semibold tracking-tight lg:hidden"
          >
            <BrandLockup />
          </Link>

          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="border-border text-muted-foreground hover:border-border-strong hover:text-foreground hidden h-8 w-64 items-center gap-2 rounded-md border px-2.5 text-[12.5px] transition-colors sm:flex"
          >
            <Search className="size-3.5" aria-hidden />
            <span>Search or jump to…</span>
            <kbd className="border-border text-muted-foreground ml-auto rounded border px-1 py-0.5 font-mono text-[10px]">
              ⌘K
            </kbd>
          </button>

          <div className="ml-auto flex min-w-0 items-center gap-2.5">
            <ManagerUnlockControl
              active={managerElevation.active}
              expiresAt={managerElevation.expiresAt}
              alreadyHasManagerAccess={alreadyHasManagerAccess}
            />
            {!posKiosk ? (
              <Link
                href="/notifications"
                aria-label={
                  unreadNotifications > 0
                    ? `Notifications (${unreadNotifications} unread)`
                    : "Notifications"
                }
                title="Notifications"
                className="border-border text-muted-foreground hover:text-foreground relative grid size-8 shrink-0 place-items-center rounded-md border transition-colors active:scale-95"
              >
                <Bell className="size-4" aria-hidden />
                {unreadNotifications > 0 ? (
                  <span className="bg-accent text-accent-foreground absolute -top-1 -right-1 grid min-w-4 place-items-center rounded-full px-1 text-[9.5px] leading-4 font-semibold tabular-nums">
                    {unreadNotifications > 99 ? "99+" : unreadNotifications}
                  </span>
                ) : null}
              </Link>
            ) : null}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Search or jump to"
              className="border-border text-muted-foreground hover:text-foreground grid size-8 shrink-0 place-items-center rounded-md border sm:hidden"
            >
              <Search className="size-4" aria-hidden />
            </button>
            <span className="text-muted-foreground hidden max-w-[220px] truncate text-[12px] lg:inline">
              @{accountLabel}
            </span>
            <ThemeToggle className="hidden lg:grid" />
            <div className="hidden lg:block">{accountSlot}</div>
          </div>
        </div>
      </header>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        permissions={permissions}
      />
    </>
  );
}
