"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  BarChart3,
  Bell,
  Boxes,
  Clock,
  Globe,
  LayoutDashboard,
  MapPin,
  Package,
  ReceiptText,
  ScanLine,
  Settings,
  Shield,
  ShoppingCart,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Capability } from "@/lib/auth/viewer";
import { canAccessModule } from "@/lib/auth/modules";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

const baseGroups: { label: string; items: NavItem[] }[] = [
  {
    label: "Overview",
    items: [
      { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
      { href: "/notifications", label: "Notifications", icon: Bell },
    ],
  },
  {
    label: "Inventory",
    items: [
      { href: "/catalogue", label: "Products", icon: Package },
      { href: "/stock", label: "Stock", icon: Boxes },
    ],
  },
  {
    label: "Point of sale",
    items: [
      { href: "/pos", label: "Terminal", icon: ScanLine },
      { href: "/pos/sales", label: "POS sales", icon: ReceiptText },
      { href: "/pos/customers", label: "Customers", icon: Users },
      { href: "/pos/shift", label: "POS shift", icon: Clock },
      { href: "/pos/settings", label: "Receipt settings", icon: Settings },
    ],
  },
  {
    label: "Operations",
    items: [
      { href: "/procurement", label: "Procurement", icon: ShoppingCart },
      { href: "/transfers", label: "Transfers", icon: ArrowLeftRight },
      { href: "/reports", label: "Reports", icon: BarChart3 },
      { href: "/online-orders", label: "Online orders", icon: Globe },
    ],
  },
  {
    label: "Settings",
    items: [
      { href: "/locations", label: "Locations", icon: MapPin },
      { href: "/admin", label: "Admin", icon: Shield },
    ],
  },
];

function isActive(pathname: string, href: string) {
  if (href === "/pos") return pathname === "/pos";
  return pathname === href || pathname.startsWith(`${href}/`);
}

const KIOSK_HREFS = new Set([
  "/pos",
  "/pos/sales",
  "/pos/customers",
  "/pos/shift",
]);

export function SidebarNav({
  permissions,
  collapsed = false,
  posKiosk = false,
  unreadNotifications = 0,
}: {
  permissions: Capability[];
  collapsed?: boolean;
  posKiosk?: boolean;
  unreadNotifications?: number;
}) {
  const pathname = usePathname();
  const groups = baseGroups
    .map((group) => ({
      ...group,
      items: group.items.filter(
        (item) =>
          canAccessModule(permissions, item.href) &&
          (!posKiosk || KIOSK_HREFS.has(item.href)),
      ),
    }))
    .filter((group) => group.items.length > 0);

  return (
    <nav
      aria-label="Main"
      className={collapsed ? "space-y-4 px-2" : "space-y-5 px-3"}
    >
      {groups.map((group) => (
        <div key={group.label}>
          {!collapsed ? (
            <p className="text-muted-foreground/80 px-2 pb-1.5 text-[10px] font-semibold tracking-[0.14em] uppercase">
              {group.label}
            </p>
          ) : null}
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active = isActive(pathname, item.href);
              const Icon = item.icon;
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    title={collapsed ? item.label : undefined}
                    aria-current={active ? "page" : undefined}
                    className={`relative flex items-center rounded-md py-2 text-[13px] transition-colors ${
                      collapsed ? "justify-center px-0" : "gap-2.5 px-2.5"
                    } ${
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
                    <span className={collapsed ? "sr-only" : "flex-1"}>
                      {item.label}
                    </span>
                    {item.href === "/notifications" &&
                    unreadNotifications > 0 ? (
                      collapsed ? (
                        <span
                          aria-label={`${unreadNotifications} unread notifications`}
                          className="bg-accent absolute top-1.5 right-2 size-2 rounded-full"
                        />
                      ) : (
                        <span className="bg-accent text-accent-foreground rounded-full px-1.5 py-0.5 text-[10px] font-semibold tabular-nums">
                          {unreadNotifications > 99
                            ? "99+"
                            : unreadNotifications}
                        </span>
                      )
                    ) : null}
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
