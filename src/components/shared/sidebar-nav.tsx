"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Boxes,
  LayoutDashboard,
  MapPin,
  Package,
  Shield,
  ShoppingCart,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Capability } from "@/lib/auth/viewer";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Visible when the viewer holds any one of these permissions. */
  permissions?: Capability[];
};

const baseGroups: { label: string; items: NavItem[] }[] = [
  {
    label: "Overview",
    items: [
      { href: "/", label: "Overview", icon: LayoutDashboard },
      { href: "/notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    label: "Inventory",
    items: [
      {
        href: "/catalogue",
        label: "Products",
        icon: Package,
        permissions: ["catalog.read"],
      },
      {
        href: "/stock",
        label: "Stock",
        icon: Boxes,
        permissions: ["inventory.read"],
      },
    ],
  },
  {
    label: "Operations",
    items: [
      {
        href: "/procurement",
        label: "Procurement",
        icon: ShoppingCart,
        permissions: ["procurement.read"],
      },
      {
        href: "/transfers",
        label: "Transfers",
        icon: ArrowLeftRight,
        permissions: [
          "inventory.transfer",
          "transfer.request",
          "transfer.approve",
        ],
      },
      {
        href: "/reports",
        label: "Reports",
        icon: BarChart3,
        permissions: ["inventory.read"],
      },
    ],
  },
  {
    label: "Settings",
    items: [
      {
        href: "/locations",
        label: "Locations",
        icon: MapPin,
        permissions: ["locations.read"],
      },
      {
        href: "/admin",
        label: "Admin",
        icon: Shield,
        permissions: ["admin.roles"],
      },
    ],
  },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

function isVisible(item: NavItem, permissions: Capability[]) {
  if (!item.permissions) return true;
  return item.permissions.some((permission) =>
    permissions.includes(permission),
  );
}

export function SidebarNav({ permissions }: { permissions: Capability[] }) {
  const pathname = usePathname();
  const groups = baseGroups
    .map((group) => ({
      ...group,
      items: group.items.filter((item) => isVisible(item, permissions)),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <nav aria-label="Main" className="space-y-5 px-3">
      {groups.map((group) => (
        <div key={group.label}>
          <p className="text-muted-foreground/80 px-2 pb-1.5 text-[10px] font-semibold tracking-[0.14em] uppercase">
            {group.label}
          </p>
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={`relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] transition-colors ${
                      active
                        ? "bg-surface-muted text-foreground font-medium"
                        : "text-muted-foreground hover:bg-surface-muted/70 hover:text-foreground"
                    }`}
                  >
                    {active ? (
                      <span
                        aria-hidden
                        className="bg-accent absolute inset-y-1.5 left-0 w-0.5 rounded-full"
                      />
                    ) : null}
                    <Icon
                      className={`size-4 shrink-0 ${
                        active ? "text-accent" : "text-muted-foreground/80"
                      }`}
                      aria-hidden
                    />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}
