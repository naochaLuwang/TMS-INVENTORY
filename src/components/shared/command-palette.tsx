"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CornerDownLeft, Search, X } from "lucide-react";

type Destination = {
  href: string;
  label: string;
  group: "Go to" | "Create";
  keywords?: string;
};

const destinations: Destination[] = [
  {
    href: "/",
    label: "Overview",
    group: "Go to",
    keywords: "dashboard home",
  },
  {
    href: "/catalogue",
    label: "Products",
    group: "Go to",
    keywords: "catalogue sku",
  },
  {
    href: "/stock",
    label: "Stock",
    group: "Go to",
    keywords: "balances movements ledger",
  },
  {
    href: "/transfers",
    label: "Transfers",
    group: "Go to",
    keywords: "in transit",
  },
  {
    href: "/procurement",
    label: "Procurement",
    group: "Go to",
    keywords: "purchasing suppliers",
  },
  {
    href: "/locations",
    label: "Locations",
    group: "Go to",
    keywords: "branches warehouse",
  },
  {
    href: "/catalogue/new",
    label: "Add product",
    group: "Create",
    keywords: "new sku",
  },
  {
    href: "/catalogue/import",
    label: "Import products",
    group: "Create",
    keywords: "csv xlsx upload",
  },
  {
    href: "/stock/opening",
    label: "Post opening stock",
    group: "Create",
    keywords: "initial count",
  },
  { href: "/stock/receipt", label: "Receive stock", group: "Create" },
  {
    href: "/stock/adjustment",
    label: "Adjust stock",
    group: "Create",
    keywords: "correction",
  },
  { href: "/transfers/new", label: "New transfer", group: "Create" },
  {
    href: "/procurement/purchase-orders/new",
    label: "New purchase order",
    group: "Create",
    keywords: "po",
  },
  {
    href: "/procurement/requisitions/new",
    label: "New requisition",
    group: "Create",
  },
  {
    href: "/procurement/suppliers/new",
    label: "Add supplier",
    group: "Create",
  },
  { href: "/locations/new", label: "Add location", group: "Create" },
];

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;
  return <PaletteDialog onClose={onClose} />;
}

function PaletteDialog({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return destinations;
    return destinations.filter((entry) =>
      `${entry.label} ${entry.group} ${entry.keywords ?? ""}`
        .toLowerCase()
        .includes(needle),
    );
  }, [query]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveIndex((index) =>
          results.length === 0 ? 0 : (index + 1) % results.length,
        );
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveIndex((index) =>
          results.length === 0
            ? 0
            : (index - 1 + results.length) % results.length,
        );
      } else if (event.key === "Enter") {
        const target = results[activeIndex];
        if (target) {
          event.preventDefault();
          onClose();
          router.push(target.href);
        }
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [results, activeIndex, onClose, router]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]">
      <button
        type="button"
        aria-label="Close search"
        onClick={onClose}
        className="bg-foreground/25 absolute inset-0"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search and jump to"
        className="bg-surface shadow-raised relative w-full max-w-lg overflow-hidden rounded-lg border"
      >
        <div className="border-border flex items-center gap-2 border-b px-3">
          <Search
            className="text-muted-foreground size-4 shrink-0"
            aria-hidden
          />
          <input
            autoFocus
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActiveIndex(0);
            }}
            placeholder="Jump to a screen or create something…"
            aria-label="Search destinations"
            className="h-11 w-full bg-transparent text-[13px] outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-muted-foreground hover:text-foreground rounded p-1"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <ul className="max-h-[52vh] overflow-y-auto py-1.5">
          {results.length === 0 ? (
            <li className="text-muted-foreground px-3 py-6 text-center text-[13px]">
              Nothing matches “{query}”.
            </li>
          ) : (
            results.map((entry, index) => (
              <li key={entry.href}>
                <button
                  type="button"
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => {
                    onClose();
                    router.push(entry.href);
                  }}
                  className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-[13px] ${
                    index === activeIndex
                      ? "bg-surface-muted text-foreground"
                      : "text-muted-foreground"
                  }`}
                >
                  <span>{entry.label}</span>
                  <span className="flex items-center gap-2 text-[11px]">
                    {entry.group}
                    {index === activeIndex ? (
                      <CornerDownLeft className="size-3" aria-hidden />
                    ) : null}
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
