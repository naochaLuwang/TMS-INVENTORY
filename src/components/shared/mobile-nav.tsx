"use client";

import { useState } from "react";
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
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Capability } from "@/lib/auth/viewer";
import { canAccessModule } from "@/lib/auth/modules";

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
}: {
  permissions: Capability[];
  posKiosk?: boolean;
}) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const tabs = tabCandidates.filter((item) =>
    isVisible(item, permissions, posKiosk),
  );
  const moreItems = moreCandidates.filter((item) =>
    isVisible(item, permissions, posKiosk),
  );
  const columns = tabs.length + (moreItems.length > 0 ? 1 : 0);

  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      <nav
        aria-label="Primary"
        className="border-border bg-surface/95 fixed inset-x-0 bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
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
                  aria-current={active ? "page" : undefined}
                  className={`flex h-14 flex-col items-center justify-center gap-1 text-[10.5px] font-medium ${
                    active ? "text-accent" : "text-muted-foreground"
                  }`}
                >
                  <Icon className="size-[18px]" aria-hidden />
                  {tab.label}
                </Link>
              </li>
            );
          })}
          {moreItems.length > 0 ? (
            <li>
              <button
                type="button"
                onClick={() => setMoreOpen(true)}
                aria-expanded={moreOpen}
                className="text-muted-foreground flex h-14 w-full flex-col items-center justify-center gap-1 text-[10.5px] font-medium"
              >
                <MoreHorizontal className="size-[18px]" aria-hidden />
                More
              </button>
            </li>
          ) : null}
        </ul>
      </nav>

      {moreOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setMoreOpen(false)}
            className="bg-foreground/25 absolute inset-0"
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="More destinations"
            className="bg-surface absolute inset-x-0 bottom-0 rounded-t-xl border-t pb-[calc(env(safe-area-inset-bottom)+1rem)]"
          >
            <div className="border-border flex items-center justify-between border-b px-4 py-3">
              <p className="text-[13px] font-semibold">More</p>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Close"
                className="text-muted-foreground hover:text-foreground rounded p-1"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
            <ul className="grid grid-cols-2 gap-1 p-2">
              {moreItems.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      onClick={() => setMoreOpen(false)}
                      className="hover:bg-surface-muted flex items-center gap-2.5 rounded-md px-3 py-3 text-[13px]"
                    >
                      <Icon
                        className="text-muted-foreground size-4"
                        aria-hidden
                      />
                      {item.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      ) : null}
    </>
  );
}
