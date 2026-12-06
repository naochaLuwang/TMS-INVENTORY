"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowLeftRight,
  Boxes,
  LayoutDashboard,
  MapPin,
  MoreHorizontal,
  Package,
  ShoppingCart,
  X,
} from "lucide-react";

const tabs = [
  { href: "/", label: "Home", icon: LayoutDashboard },
  { href: "/stock", label: "Stock", icon: Boxes },
  { href: "/transfers", label: "Transfers", icon: ArrowLeftRight },
  { href: "/catalogue", label: "Products", icon: Package },
];

const moreItems = [
  { href: "/procurement", label: "Procurement", icon: ShoppingCart },
  { href: "/locations", label: "Locations", icon: MapPin },
  { href: "/catalogue/import", label: "Import products", icon: Package },
  { href: "/catalogue/new", label: "Add product", icon: Package },
  { href: "/stock/opening", label: "Post opening stock", icon: Boxes },
  { href: "/stock/receipt", label: "Receive stock", icon: Boxes },
  { href: "/stock/adjustment", label: "Adjust stock", icon: Boxes },
  { href: "/transfers/new", label: "New transfer", icon: ArrowLeftRight },
];

export function MobileNav() {
  const pathname = usePathname();
  const [moreOpen, setMoreOpen] = useState(false);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  return (
    <>
      <nav
        aria-label="Primary"
        className="border-border bg-surface/95 fixed inset-x-0 bottom-0 z-30 border-t pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      >
        <ul className="grid grid-cols-5">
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
