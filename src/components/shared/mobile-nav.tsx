"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Boxes,
  Clock,
  FolderTree,
  LayoutDashboard,
  LogOut,
  Globe,
  MapPin,
  MoreHorizontal,
  Package,
  Percent,
  ScanLine,
  Shield,
  ShoppingCart,
  Sparkles,
  SunMoon,
  TicketPercent,
  User,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Capability } from "@/lib/auth/viewer";
import { canAccessModule } from "@/lib/auth/modules";
import { signOut } from "@/lib/auth/actions";
import { hapticImpact } from "@/lib/native/haptics";
import { ThemeToggle } from "./theme-toggle";

type MobileItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

const tabCandidates: MobileItem[] = [
  { href: "/dashboard", label: "Home", icon: LayoutDashboard },
  { href: "/pos", label: "POS", icon: ScanLine },
  { href: "/stock", label: "Stock", icon: Boxes },
  { href: "/transfers", label: "Transfers", icon: ArrowLeftRight },
  { href: "/catalogue", label: "Products", icon: Package },
];

const moreCandidates: MobileItem[] = [
  { href: "/pos/sales", label: "POS sales", icon: ShoppingCart },
  { href: "/pos/shift", label: "POS shift", icon: Clock },
  { href: "/notifications", label: "Notifications", icon: Bell },
  { href: "/catalogue/categories", label: "Categories", icon: FolderTree },
  { href: "/catalogue/presets", label: "Preset discounts", icon: Percent },
  { href: "/procurement", label: "Procurement", icon: ShoppingCart },
  { href: "/online-orders", label: "Online orders", icon: Globe },
  { href: "/reports", label: "Reports", icon: BarChart3 },
  { href: "/reports/eod", label: "EOD digest", icon: SunMoon },
  { href: "/locations", label: "Locations", icon: MapPin },
  { href: "/admin/promos", label: "Auto-promos", icon: Sparkles },
  { href: "/admin/coupons", label: "POS coupons", icon: TicketPercent },
  { href: "/admin", label: "Admin console", icon: Shield },
];

const KIOSK_HREFS = new Set([
  "/pos",
  "/pos/sales",
  "/pos/customers",
  "/pos/shift",
]);

function isVisible(
  item: MobileItem,
  permissions: Capability[],
  posKiosk: boolean,
) {
  return (
    canAccessModule(permissions, item.href) &&
    (!posKiosk || KIOSK_HREFS.has(item.href))
  );
}

export function MobileNav({
  permissions,
  posKiosk = false,
  username,
}: {
  permissions: Capability[];
  posKiosk?: boolean;
  username?: string;
}) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);
  const sheetRef = useRef<HTMLDivElement>(null);
  const touchStartYRef = useRef<number | null>(null);

  function closeMore() {
    setMoreOpen(false);
    setDragY(0);
    setDragging(false);
  }

  useEffect(() => {
    function onCloseOverlays() {
      closeMore();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") closeMore();
    }
    window.addEventListener("tms:close-overlays", onCloseOverlays);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("tms:close-overlays", onCloseOverlays);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  function onSheetTouchStart(event: React.TouchEvent<HTMLDivElement>) {
    if (event.touches.length !== 1) return;
    if ((sheetRef.current?.scrollTop ?? 0) > 2) return;
    touchStartYRef.current = event.touches[0].clientY;
    setDragging(true);
  }

  function onSheetTouchMove(event: React.TouchEvent<HTMLDivElement>) {
    if (touchStartYRef.current === null) return;
    const delta = event.touches[0].clientY - touchStartYRef.current;
    if (delta > 0) {
      setDragY(delta);
    } else {
      setDragY(0);
    }
  }

  function onSheetTouchEnd() {
    if (touchStartYRef.current === null) return;
    touchStartYRef.current = null;
    setDragging(false);
    if (dragY > 85) {
      hapticImpact("light");
      closeMore();
    } else {
      setDragY(0);
    }
  }

  const tabs = tabCandidates.filter((item) =>
    isVisible(item, permissions, posKiosk),
  );
  const moreItems = moreCandidates.filter((item) =>
    isVisible(item, permissions, posKiosk),
  );
  const columns = tabs.length + 1;

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      <nav
        aria-label="Primary"
        className="border-border bg-surface/95 fixed inset-x-0 bottom-0 z-50 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur select-none lg:hidden"
      >
        <ul
          className="grid"
          style={{
            gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
          }}
        >
          {tabs.map((tab) => {
            const active = isActive(tab.href);
            const Icon = tab.icon;
            return (
              <li key={tab.href}>
                <Link
                  href={tab.href}
                  onClick={() => {
                    hapticImpact("light");
                    closeMore();
                  }}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-14 flex-col items-center justify-center gap-1 text-[10.5px] font-medium transition-transform active:scale-95 ${
                    active && !moreOpen
                      ? "text-accent"
                      : "text-muted-foreground"
                  }`}
                >
                  <Icon className="size-[18px]" aria-hidden />
                  {tab.label}
                </Link>
              </li>
            );
          })}
          <li>
            <button
              type="button"
              onClick={() => {
                hapticImpact("light");
                if (moreOpen) closeMore();
                else setMoreOpen(true);
              }}
              aria-expanded={moreOpen}
              className={`flex h-14 w-full flex-col items-center justify-center gap-1 text-[10.5px] font-medium transition-transform active:scale-95 ${
                moreOpen ? "text-accent" : "text-muted-foreground"
              }`}
            >
              <MoreHorizontal className="size-[18px]" aria-hidden />
              More
            </button>
          </li>
        </ul>
      </nav>

      {moreOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            onClick={closeMore}
            className="bg-foreground/30 absolute inset-0 backdrop-blur-[1px]"
          />
          <div
            ref={sheetRef}
            role="dialog"
            aria-modal="true"
            aria-label="More destinations"
            onTouchStart={onSheetTouchStart}
            onTouchMove={onSheetTouchMove}
            onTouchEnd={onSheetTouchEnd}
            onTouchCancel={onSheetTouchEnd}
            style={{
              transform: dragY > 0 ? `translateY(${dragY}px)` : undefined,
            }}
            className={`bg-surface border-border absolute inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] max-h-[75dvh] overflow-y-auto rounded-t-2xl border-t pb-3 shadow-2xl ${
              dragging ? "transition-none" : "transition-transform duration-200"
            }`}
          >
            <div className="bg-border-strong mx-auto mt-2.5 h-1 w-10 rounded-full" />
            <div className="border-border flex items-center justify-between border-b px-4 py-3">
              <div className="flex min-w-0 items-center gap-2">
                <span className="bg-surface-muted text-muted-foreground grid size-7 shrink-0 place-items-center rounded-full">
                  <User className="size-3.5" aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-semibold">
                    {username ? `@${username}` : "Account & menu"}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeMore}
                aria-label="Close"
                className="text-muted-foreground hover:text-foreground rounded-md p-1.5 active:scale-95"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>

            <div className="space-y-3 p-3">
              <ThemeToggle variant="row" />

              {moreItems.length > 0 ? (
                <ul className="grid grid-cols-2 gap-1.5">
                  {moreItems.map((item) => {
                    const Icon = item.icon;
                    const active = isActive(item.href);
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          onClick={() => {
                            hapticImpact("light");
                            closeMore();
                          }}
                          className={`flex items-center gap-2.5 rounded-lg border px-3 py-2.5 text-[13px] transition-transform active:scale-[0.98] ${
                            active
                              ? "border-accent/40 bg-accent-soft text-accent-foreground font-medium"
                              : "border-border bg-surface-muted/40 hover:bg-surface-muted"
                          }`}
                        >
                          <Icon
                            className={`size-4 shrink-0 ${
                              active ? "text-accent" : "text-muted-foreground"
                            }`}
                            aria-hidden
                          />
                          <span className="truncate">{item.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ) : null}

              <div className="border-border border-t pt-3">
                <form action={signOut}>
                  <button
                    type="submit"
                    onClick={() => hapticImpact("medium")}
                    className="border-danger/30 bg-danger-soft text-danger flex w-full items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-[13px] font-medium transition-transform active:scale-[0.98]"
                  >
                    <LogOut className="size-4" aria-hidden />
                    Sign out
                  </button>
                </form>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
