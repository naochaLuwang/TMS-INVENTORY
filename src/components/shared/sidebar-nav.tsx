"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/", label: "Overview" },
  { href: "/catalogue", label: "Products" },
  { href: "/stock", label: "Stock" },
  { href: "/transfers", label: "Transfers" },
  { href: "/procurement", label: "Procurement" },
  { href: "/locations", label: "Locations" },
];

export function SidebarNav() {
  const pathname = usePathname();

  return (
    <nav className="flex gap-1 overflow-x-auto lg:flex-col">
      {items.map((item) => {
        const active =
          item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
        return (
          <Link
            key={item.href}
            href={item.href}
            className={`rounded-md px-3 py-2 text-[13px] whitespace-nowrap ${
              active
                ? "bg-surface-muted text-foreground font-medium"
                : "text-muted-foreground hover:bg-surface-muted hover:text-foreground"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
