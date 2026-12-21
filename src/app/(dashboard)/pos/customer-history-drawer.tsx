"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ExternalLink, History, PackageCheck, Plus, X } from "lucide-react";
import type { PosCustomerDetail, PosProduct } from "@/modules/pos/server";
import { formatDateTime, formatMoney } from "@/lib/format";
import { StatusBadge } from "@/components/ui/status-badge";
import { secondaryButtonSmClass } from "@/components/shared/form";

type Tab = "all" | "store" | "online";

export function CustomerHistoryDrawer({
  open,
  loading,
  error,
  detail,
  products,
  onClose,
  onAddProduct,
}: {
  open: boolean;
  loading: boolean;
  error?: string;
  detail: PosCustomerDetail | null;
  products: PosProduct[];
  onClose: () => void;
  onAddProduct: (product: PosProduct) => void;
}) {
  const [tab, setTab] = useState<Tab>("all");

  const productByVariant = useMemo(() => {
    const byVariant = new Map<string, PosProduct>();
    const bySku = new Map<string, PosProduct>();
    for (const product of products) {
      if (!byVariant.has(product.variantId)) {
        byVariant.set(product.variantId, product);
      }
      if (product.sku && !bySku.has(product.sku.toLowerCase())) {
        bySku.set(product.sku.toLowerCase(), product);
      }
    }
    return { byVariant, bySku };
  }, [products]);

  const timeline = useMemo(() => {
    if (!detail) return [];
    const store = detail.sales.map((s) => ({
      kind: "store" as const,
      createdAt: s.createdAt,
      sale: s,
    }));
    const online = detail.onlineOrders.map((o) => ({
      kind: "online" as const,
      createdAt: o.createdAt,
      order: o,
    }));
    const merged =
      tab === "store"
        ? store
        : tab === "online"
          ? online
          : [...store, ...online];
    return merged
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, 12);
  }, [detail, tab]);

  if (!open) return null;

  const tabClass = (active: boolean) =>
    `rounded px-2 py-0.5 text-[11px] font-medium transition-colors ${
      active
        ? "bg-foreground text-background"
        : "text-muted-foreground hover:bg-surface-muted hover:text-foreground"
    }`;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/35"
      role="dialog"
      aria-modal="true"
      aria-label="Customer purchase history"
      onClick={onClose}
    >
      <div
        className="border-border bg-surface flex h-full w-full max-w-lg flex-col border-l shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="border-border flex items-center justify-between gap-3 border-b px-4 py-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <History
                className="text-muted-foreground size-4 shrink-0"
                aria-hidden
              />
              <h2 className="truncate text-[14px] font-semibold">
                {detail ? detail.name : "Customer history"}
              </h2>
              {detail?.source === "online" ? (
                <span className="bg-info-soft text-info shrink-0 rounded px-1.5 py-0.5 text-[9.5px] font-semibold tracking-[0.06em] uppercase">
                  Online
                </span>
              ) : null}
            </div>
            {detail ? (
              <p className="text-muted-foreground mt-0.5 truncate text-[11.5px]">
                {detail.phone ?? "No phone"}
                {detail.email ? ` · ${detail.email}` : ""}
              </p>
            ) : null}
          </div>
          <div className="flex items-center gap-1.5">
            {detail ? (
              <Link
                href={`/pos/customers/${detail.id}`}
                target="_blank"
                className={secondaryButtonSmClass}
              >
                Full profile
                <ExternalLink className="ml-1 inline size-3" aria-hidden />
              </Link>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close history"
              className="border-border hover:bg-surface-muted flex size-8 items-center justify-center rounded-md border"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4">
          {loading ? (
            <p className="text-muted-foreground py-8 text-center text-[12.5px]">
              Loading store & online history…
            </p>
          ) : error ? (
            <p className="border-danger/30 bg-danger-soft text-danger rounded-md border px-3 py-2 text-[12.5px]">
              {error}
            </p>
          ) : detail ? (
            <>
              {detail.readyPickupOrders.length > 0 ? (
                <div className="border-info/30 bg-info-soft/50 rounded-md border px-3 py-2 text-[12px]">
                  <div className="text-info flex items-center gap-1.5 font-semibold">
                    <PackageCheck className="size-4 shrink-0" aria-hidden />
                    <span>
                      {detail.readyPickupOrders.length} online pickup order
                      {detail.readyPickupOrders.length === 1 ? "" : "s"} ready
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap gap-2">
                    {detail.readyPickupOrders.map((order) => (
                      <Link
                        key={order.id}
                        href={`/online-orders/${order.id}`}
                        target="_blank"
                        className="font-mono text-[11.5px] underline"
                      >
                        #{order.id.slice(0, 8)} ({formatMoney(order.total)})
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-3 gap-2">
                <div className="border-border bg-surface-muted/50 rounded-md border p-2.5">
                  <p className="text-muted-foreground text-[10px] font-medium uppercase">
                    In-store
                  </p>
                  <p className="mt-0.5 text-[14px] font-semibold tabular-nums">
                    {formatMoney(detail.totalSpend)}
                  </p>
                  <p className="text-muted-foreground text-[10.5px]">
                    {detail.billCount} bill{detail.billCount === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="border-border bg-surface-muted/50 rounded-md border p-2.5">
                  <p className="text-muted-foreground text-[10px] font-medium uppercase">
                    Online
                  </p>
                  <p className="mt-0.5 text-[14px] font-semibold tabular-nums">
                    {formatMoney(detail.onlineSpend)}
                  </p>
                  <p className="text-muted-foreground text-[10.5px]">
                    {detail.onlineOrderCount} order
                    {detail.onlineOrderCount === 1 ? "" : "s"}
                  </p>
                </div>
                <div className="border-border bg-surface-muted/50 rounded-md border p-2.5">
                  <p className="text-muted-foreground text-[10px] font-medium uppercase">
                    Open due
                  </p>
                  <p
                    className={`mt-0.5 text-[14px] font-semibold tabular-nums ${
                      detail.dueTotal > 0 ? "text-warning" : ""
                    }`}
                  >
                    {formatMoney(detail.dueTotal)}
                  </p>
                  <p className="text-muted-foreground text-[10.5px]">
                    Combined{" "}
                    {formatMoney(detail.totalSpend + detail.onlineSpend)}
                  </p>
                </div>
              </div>

              {detail.topItems.length > 0 ? (
                <section className="space-y-2">
                  <h3 className="text-muted-foreground text-[11px] font-semibold tracking-[0.06em] uppercase">
                    Recently & frequently bought
                  </h3>
                  <ul className="border-border divide-border divide-y rounded-md border">
                    {detail.topItems.slice(0, 6).map((item) => {
                      const match =
                        (item.variantId
                          ? productByVariant.byVariant.get(item.variantId)
                          : undefined) ??
                        (item.sku
                          ? productByVariant.bySku.get(item.sku.toLowerCase())
                          : undefined);
                      return (
                        <li
                          key={item.key}
                          className="flex items-center justify-between gap-2 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-[12px] font-medium">
                              {item.name}
                              {item.variantTitle
                                ? ` · ${item.variantTitle}`
                                : ""}
                            </p>
                            <p className="text-muted-foreground text-[10.5px]">
                              {item.totalQty} bought
                              {item.storeQty > 0 && item.onlineQty > 0
                                ? ` (${item.storeQty} store, ${item.onlineQty} online)`
                                : item.onlineQty > 0
                                  ? " (online)"
                                  : " (store)"}
                              {item.sku ? ` · ${item.sku}` : ""}
                            </p>
                          </div>
                          {match ? (
                            <button
                              type="button"
                              onClick={() => onAddProduct(match)}
                              className={secondaryButtonSmClass}
                            >
                              <Plus
                                className="mr-0.5 inline size-3"
                                aria-hidden
                              />
                              Add
                            </button>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}

              <section className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-muted-foreground text-[11px] font-semibold tracking-[0.06em] uppercase">
                    Recent orders & bills
                  </h3>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setTab("all")}
                      className={tabClass(tab === "all")}
                    >
                      All
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab("store")}
                      className={tabClass(tab === "store")}
                    >
                      Store ({detail.sales.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setTab("online")}
                      className={tabClass(tab === "online")}
                    >
                      Online ({detail.onlineOrders.length})
                    </button>
                  </div>
                </div>

                {timeline.length === 0 ? (
                  <p className="border-border text-muted-foreground rounded-md border py-6 text-center text-[12px]">
                    No purchases in this view.
                  </p>
                ) : (
                  <ul className="border-border divide-border divide-y rounded-md border">
                    {timeline.map((entry) =>
                      entry.kind === "store" ? (
                        <li key={`s-${entry.sale.id}`}>
                          <Link
                            href={`/pos/sales/${entry.sale.id}`}
                            target="_blank"
                            className="hover:bg-surface-muted/60 flex items-center justify-between gap-2 px-3 py-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="border-border bg-surface-muted rounded border px-1 py-0.5 text-[9px] font-semibold uppercase">
                                  Store
                                </span>
                                <span className="font-mono text-[12px] font-semibold">
                                  {entry.sale.saleNo}
                                </span>
                                <StatusBadge status={entry.sale.status} />
                              </div>
                              {entry.sale.itemsSummary ? (
                                <p className="text-muted-foreground mt-0.5 truncate text-[11px]">
                                  {entry.sale.itemsSummary}
                                </p>
                              ) : null}
                              <p className="text-muted-foreground text-[10.5px]">
                                {formatDateTime(entry.sale.createdAt)}
                              </p>
                            </div>
                            <span className="shrink-0 text-[12.5px] font-medium tabular-nums">
                              {formatMoney(entry.sale.grandTotal)}
                            </span>
                          </Link>
                        </li>
                      ) : (
                        <li key={`o-${entry.order.id}`}>
                          <Link
                            href={`/online-orders/${entry.order.id}`}
                            target="_blank"
                            className="hover:bg-surface-muted/60 flex items-center justify-between gap-2 px-3 py-2"
                          >
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span className="bg-info-soft text-info rounded px-1 py-0.5 text-[9px] font-semibold uppercase">
                                  Online
                                </span>
                                <span className="font-mono text-[12px] font-semibold">
                                  #{entry.order.id.slice(0, 8)}
                                </span>
                                <StatusBadge status={entry.order.status} />
                              </div>
                              {entry.order.items.length > 0 ? (
                                <p className="text-muted-foreground mt-0.5 truncate text-[11px]">
                                  {entry.order.items.reduce(
                                    (s, i) => s + i.qty,
                                    0,
                                  )}{" "}
                                  item(s) · {entry.order.items[0].name}
                                </p>
                              ) : null}
                              <p className="text-muted-foreground text-[10.5px]">
                                {formatDateTime(entry.order.createdAt)}
                              </p>
                            </div>
                            <span className="shrink-0 text-[12.5px] font-medium tabular-nums">
                              {formatMoney(entry.order.total)}
                            </span>
                          </Link>
                        </li>
                      ),
                    )}
                  </ul>
                )}
              </section>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
