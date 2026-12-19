"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Boxes,
  LayoutDashboard,
  MapPin,
  MoreHorizontal,
  Package,
  Shield,
  ShoppingCart,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Capability } from "@/lib/auth/viewer";

type MobileItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  permissions?: Capability[];
};

const tabCandidates: MobileItem[] = [
  { href: "/", label: "Home", icon: LayoutDashboard },
  {
    href: "/stock",
    label: "Stock",
    icon: Boxes,
    permissions: ["inventory.read"],
  },
  {
    href: "/transfers",
    label: "Transfers",
    icon: ArrowLeftRight,
    permissions: ["inventory.transfer", "transfer.request", "transfer.approve"],
  },
  {
    href: "/catalogue",
    label: "Products",
    icon: Package,
    permissions: ["catalog.read"],
  },
];

const moreCandidates: MobileItem[] = [
  {
    href: "/notifications",
    label: "Notifications",
    icon: Bell,
  },
  {
    href: "/procurement",
    label: "Procurement",
    icon: ShoppingCart,
    permissions: ["procurement.read"],
  },
  {
    href: "/reports",
    label: "Reports",
    icon: BarChart3,
    permissions: ["inventory.read"],
  },
  {
    href: "/locations",
    label: "Locations",
    icon: MapPin,
    permissions: ["locations.read"],
  },
  {
    href: "/admin",
    label: "Admin console",
    icon: Shield,
    permissions: ["admin.roles"],
  },
];

function isVisible(item: MobileItem, permissions: Capability[]) {
  if (!item.permissions) return true;
  return item.permissions.some((permission) =>
    permissions.includes(permission),
  );
}

export function MobileNav({ permissions }: { permissions: Capability[] }) {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);
  const tabs = tabCandidates.filter((item) => isVisible(item, permissions));
  const moreItems = moreCandidates.filter((item) =>
    isVisible(item, permissions),
  );
  const columns = tabs.length + (moreItems.length > 0 ? 1 : 0);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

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
