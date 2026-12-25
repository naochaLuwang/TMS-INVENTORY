"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CornerDownLeft, Search, X } from "lucide-react";
import type { Capability } from "@/lib/auth/viewer";
import { canAccessModule } from "@/lib/auth/modules";

type Destination = {
  href: string;
  label: string;
  group: string;
  keywords?: string;
  hint?: string;
};

const destinations: Destination[] = [
  {
    href: "/dashboard",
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
    href: "/catalogue/labels",
    label: "Print barcode labels",
    group: "Create",
    keywords: "tags stickers thermal",
  },
  {
    href: "/pos/customers",
    label: "POS customers",
    group: "Go to",
    keywords: "crm dues phone",
  },
  {
    href: "/stock",
    label: "Stock",
    group: "Go to",
    keywords: "balances movements ledger",
  },
  {
    href: "/pos",
    label: "POS terminal",
    group: "Go to",
    keywords: "sell checkout counter",
  },
  {
    href: "/pos/sales",
    label: "POS sales",
    group: "Go to",
    keywords: "receipts refunds",
  },
  {
    href: "/pos/shift",
    label: "POS shift",
    group: "Go to",
    keywords: "drawer cash close",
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
    href: "/procurement/purchase-invoices",
    label: "Purchase invoices",
    group: "Go to",
    keywords: "direct supplier purchase goods receipt",
  },
  {
    href: "/online-orders",
    label: "Online orders",
    group: "Go to",
    keywords: "website ecommerce integration",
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
    href: "/procurement/purchase-invoices/new",
    label: "New purchase invoice",
    group: "Create",
    keywords: "direct supplier purchase stock",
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
  permissions,
}: {
  open: boolean;
  onClose: () => void;
  permissions: Capability[];
}) {
  if (!open) return null;
  return <PaletteDialog onClose={onClose} permissions={permissions} />;
}

function PaletteDialog({
  onClose,
  permissions,
}: {
  onClose: () => void;
  permissions: Capability[];
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [liveResults, setLiveResults] = useState<Destination[]>([]);

  const available = useMemo(
    () =>
      destinations.filter((entry) => canAccessModule(permissions, entry.href)),
    [permissions],
  );

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/v1/search?q=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal },
        );
        if (!res.ok) return;
        const json = (await res.json()) as { results?: Destination[] };
        setLiveResults(json.results ?? []);
      } catch {
        // Ignore aborted or offline searches.
      }
    }, 180);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query]);

  const results = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return available;
    const navMatches = available.filter((entry) =>
      `${entry.label} ${entry.group} ${entry.keywords ?? ""}`
        .toLowerCase()
        .includes(needle),
    );
    const live = query.trim().length >= 2 ? liveResults : [];
    return [...live, ...navMatches];
  }, [available, liveResults, query]);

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
    window.addEventListener("tms:close-overlays", onClose);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("tms:close-overlays", onClose);
    };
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
            placeholder="Jump to a screen, SKU, bill no. or customer…"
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
                  <span>
                    <span>{entry.label}</span>
                    {entry.hint ? (
                      <span className="text-muted-foreground ml-2 font-mono text-[11px]">
                        {entry.hint}
                      </span>
                    ) : null}
                  </span>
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
