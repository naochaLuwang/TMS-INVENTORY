"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  Boxes,
  LayoutDashboard,
  MapPin,
  Package,
  ShoppingCart,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

type NavItem = { href: string; label: string; icon: LucideIcon };

const groups: { label: string; items: NavItem[] }[] = [
  {
    label: "Overview",
    items: [{ href: "/", label: "Overview", icon: LayoutDashboard }],
  },
  {
    label: "Inventory",
    items: [
      { href: "/catalogue", label: "Products", icon: Package },
      { href: "/stock", label: "Stock", icon: Boxes },
    ],
  },
  {
    label: "Procurement",
    items: [{ href: "/procurement", label: "Procurement", icon: ShoppingCart }],
  },
  {
    label: "Transfers",
    items: [{ href: "/transfers", label: "Transfers", icon: ArrowLeftRight }],
  },
  {
    label: "Settings",
    items: [{ href: "/locations", label: "Locations", icon: MapPin }],
  },
];

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname.startsWith(href);
}

export function SidebarNav() {
  const pathname = usePathname();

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
